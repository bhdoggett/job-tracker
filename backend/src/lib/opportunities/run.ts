import { and, desc, eq, isNull, ne } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type Anthropic from "@anthropic-ai/sdk";
import * as schema from "../../db/schema/index";
import {
  opportunities,
  opportunityRuns,
  opportunitySettings,
  type OpportunityRunTrigger,
  type OpportunityVerdict,
} from "../../db/schema/index";
import { assessFit } from "./fit";
import { gateReason, rank } from "./rank";
import { scoreBatch, type Profile, type ScoreInput, type ScoreResult } from "./score";
import type { Searcher } from "./search";
import { checkListing, mapLimit, titleKey, urlKey, type Candidate, type Checked, type Fetcher } from "./verify";

type Db = PostgresJsDatabase<typeof schema>;
type Settings = typeof opportunitySettings.$inferSelect;
type Row = typeof opportunities.$inferSelect;

export const MAX_SCORED_PER_RUN = 100;
export const SCORE_BATCH_SIZE = 10;
const CHECK_CONCURRENCY = 4;

export interface RunDeps {
  searcher: Searcher | null;
  claude: Anthropic | null;
  fetcher?: Fetcher;
  now?: () => Date;
  /** Swappable for tests. */
  score?: (profile: Profile, batch: ScoreInput[]) => Promise<ScoreResult[]>;
}

/** The settings row, created with defaults the first time. */
export async function getSettings(db: Db): Promise<Settings> {
  const [row] = await db.select().from(opportunitySettings).orderBy(opportunitySettings.id).limit(1);
  if (row) return row;
  const [created] = await db.insert(opportunitySettings).values({}).returning();
  return created;
}

const VERDICT_ORDER: Record<OpportunityVerdict, number> = { open: 0, unverified: 1, closed: 2 };

/** One listing per title among new finds, preferring the one most likely open. */
export function dedupeChecked(checked: (Checked & { label: string })[]) {
  const groups = new Map<string, (Checked & { label: string })[]>();
  for (const c of checked) {
    const key = titleKey(c.title) || c.url;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.values()].map((group) => {
    const [kept, ...rest] = [...group].sort((a, b) => VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict]);
    return {
      kept,
      duplicates: rest.map((r) => r.url),
      labels: [...new Set(group.map((g) => g.label))],
    };
  });
}

class RunLog {
  lines: string[] = [];
  add(line: string) {
    this.lines.push(`${new Date().toISOString().slice(11, 19)} ${line}`);
  }
}

async function finish(db: Db, runId: number, values: Partial<typeof opportunityRuns.$inferInsert>) {
  await db
    .update(opportunityRuns)
    .set({ ...values, finishedAt: new Date() })
    .where(eq(opportunityRuns.id, runId));
}

let active: Promise<void> | null = null;

export function isRunning(): boolean {
  return active !== null;
}

/**
 * Start a run in the background and return its id at once. Only one run at a
 * time: a second call while one is going returns null.
 */
export async function startRun(db: Db, deps: RunDeps, trigger: OpportunityRunTrigger): Promise<number | null> {
  if (active) return null;
  const [run] = await db
    .insert(opportunityRuns)
    .values({ trigger, provider: deps.searcher?.provider ?? null })
    .returning();
  active = executeRun(db, deps, trigger, run.id)
    .catch((err) => console.error("Opportunity run crashed:", err))
    .finally(() => {
      active = null;
    });
  return run.id;
}

/** Wait for the active run, if any (tests and shutdown). */
export async function waitForRun(): Promise<void> {
  await active;
}

/** Runs left "running" by a server that stopped mid-run. */
export async function failOrphanedRuns(db: Db): Promise<void> {
  await db
    .update(opportunityRuns)
    .set({ state: "failed", error: "The server stopped during this run.", finishedAt: new Date() })
    .where(eq(opportunityRuns.state, "running"));
}

export async function executeRun(db: Db, deps: RunDeps, trigger: OpportunityRunTrigger, runId: number): Promise<void> {
  const log = new RunLog();
  const now = (deps.now ?? (() => new Date()))();
  try {
    const settings = await getSettings(db);
    const counts = { found: 0, added: 0, open: 0, closed: 0, unverified: 0, scored: 0 };

    if (trigger !== "rescore") {
      // 1. Search.
      const candidates: Candidate[] = [];
      if (trigger === "manual" || trigger === "schedule") {
        if (!deps.searcher) {
          throw new Error("No search engine is set up. Add ANTHROPIC_API_KEY or EXA_API_KEY to .env and restart.");
        }
        if (settings.queries.length === 0) throw new Error("Add at least one search in Settings first.");
        let failures = 0;
        for (const q of settings.queries) {
          try {
            const hits = await deps.searcher.search(q);
            log.add(`search "${q.label}": ${hits.length} results`);
            candidates.push(...hits);
          } catch (err) {
            failures++;
            log.add(`search "${q.label}" failed: ${(err as Error).message}`);
          }
        }
        if (failures === settings.queries.length) throw new Error("Every search failed; see the log.");
      }
      const unique = [...new Map(candidates.map((c) => [c.url, c])).values()];
      counts.found = unique.length;

      // 2. Split into new finds and listings already known.
      const existing = await db.select().from(opportunities);
      const byKey = new Map(existing.map((r) => [r.urlKey, r]));
      const byTitle = new Map(existing.map((r) => [titleKey(r.title), r]));
      const fresh: Candidate[] = [];
      const seenAgain = new Map<number, Set<string>>();
      const noteSeen = (row: Row, label: string, url?: string) => {
        const labels = seenAgain.get(row.id) ?? new Set(row.sources);
        labels.add(label);
        seenAgain.set(row.id, labels);
        if (url && url !== row.url && !row.duplicates.includes(url)) row.duplicates.push(url);
      };
      for (const c of unique) {
        const known = byKey.get(urlKey(c.url)) ?? (c.title ? byTitle.get(titleKey(c.title)) : undefined);
        if (known) noteSeen(known, c.label, c.url);
        else fresh.push(c);
      }

      // Known listings still worth showing get checked again, so closed ones drop off.
      const recheck = existing.filter(
        (r) => r.verdict !== "closed" && (r.status === "new" || r.status === "saved")
      );

      // 3. Live check.
      const checkOpts = { now, maxAgeDays: settings.maxAgeDays, fetcher: deps.fetcher };
      const freshChecked = await mapLimit(fresh, CHECK_CONCURRENCY, async (c) => ({
        ...(await checkListing(c, checkOpts)),
        label: c.label,
      }));
      const rechecked = await mapLimit(recheck, CHECK_CONCURRENCY, (r) =>
        checkListing({ url: r.url, title: r.title, text: r.excerpt, label: "" }, checkOpts)
      );

      // 4. Save.
      for (const { kept, duplicates, labels } of dedupeChecked(freshChecked)) {
        const { fit, reasons } = assessFit(kept.title, kept.excerpt, settings.location);
        const inserted = await db
          .insert(opportunities)
          .values({
            urlKey: urlKey(kept.url),
            url: kept.url,
            title: kept.title,
            employer: kept.employer,
            excerpt: kept.excerpt,
            sources: labels,
            duplicates,
            verdict: kept.verdict,
            verdictReason: kept.reason,
            httpStatus: kept.status,
            datePosted: kept.datePosted,
            validThrough: kept.validThrough,
            fit,
            fitReasons: reasons,
            firstSeenAt: now,
            lastCheckedAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: opportunities.id });
        if (inserted.length) counts.added++;
        counts[kept.verdict]++;
      }
      for (const [i, r] of recheck.entries()) {
        const c = rechecked[i];
        // A blocked page keeps the excerpt it had; a readable one replaces it.
        const excerpt = c.status !== null && c.status >= 200 && c.status < 300 ? c.excerpt : r.excerpt;
        await db
          .update(opportunities)
          .set({
            verdict: c.verdict,
            verdictReason: c.reason,
            httpStatus: c.status,
            datePosted: c.datePosted ?? r.datePosted,
            validThrough: c.validThrough ?? r.validThrough,
            excerpt,
            employer: r.employer ?? c.employer,
            lastCheckedAt: now,
          })
          .where(eq(opportunities.id, r.id));
        counts[c.verdict]++;
      }
      for (const [id, labels] of seenAgain) {
        const row = existing.find((r) => r.id === id)!;
        await db
          .update(opportunities)
          .set({ sources: [...labels], duplicates: row.duplicates })
          .where(eq(opportunities.id, id));
      }
      log.add(
        `checked ${freshChecked.length} new and ${rechecked.length} known: ${counts.open} open, ${counts.closed} closed, ${counts.unverified} unconfirmed`
      );
    }

    // 5. Score with Claude.
    const scorer =
      deps.score ?? (deps.claude ? (p: Profile, b: ScoreInput[]) => scoreBatch(deps.claude!, p, b) : null);
    if (!scorer) {
      log.add("scoring skipped: no Anthropic credential");
    } else {
      if (trigger === "rescore") {
        await db
          .update(opportunities)
          .set({ answers: null, score: null, gate: null, summary: null, scoredAt: null })
          .where(ne(opportunities.status, "dismissed"));
      }
      const toScore = await db
        .select()
        .from(opportunities)
        .where(
          and(
            isNull(opportunities.answers),
            ne(opportunities.verdict, "closed"),
            ne(opportunities.fit, "rejected"),
            ne(opportunities.status, "dismissed")
          )
        )
        .orderBy(desc(opportunities.firstSeenAt))
        .limit(MAX_SCORED_PER_RUN);
      const profile: Profile = {
        candidate: settings.candidate,
        priorities: settings.priorities,
        location: settings.location,
      };
      const batches: Row[][] = [];
      for (let i = 0; i < toScore.length; i += SCORE_BATCH_SIZE) batches.push(toScore.slice(i, i + SCORE_BATCH_SIZE));
      await mapLimit(batches, 2, async (batch) => {
        try {
          const results = await scorer(
            profile,
            batch.map((r) => ({ id: String(r.id), title: r.title, excerpt: r.excerpt }))
          );
          for (const res of results) {
            await db
              .update(opportunities)
              .set({
                answers: res.answers,
                summary: res.summary,
                score: rank(res.answers),
                gate: gateReason(res.answers),
                scoredAt: new Date(),
              })
              .where(eq(opportunities.id, Number(res.id)));
            counts.scored++;
          }
        } catch (err) {
          log.add(`scoring a batch failed: ${(err as Error).message}`);
        }
      });
      log.add(`scored ${counts.scored} of ${toScore.length}`);
    }

    await finish(db, runId, { state: "succeeded", ...counts, log: log.lines });
  } catch (err) {
    log.add(`failed: ${(err as Error).message}`);
    await finish(db, runId, { state: "failed", error: (err as Error).message, log: log.lines });
  }
}
