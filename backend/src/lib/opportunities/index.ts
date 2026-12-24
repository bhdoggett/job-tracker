import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { desc, eq, inArray } from "drizzle-orm";
import * as schema from "../../db/schema/index";
import { opportunities, opportunityRuns } from "../../db/schema/index";
import { env } from "../env";
import { claudeClient, hasClaudeCredentials } from "./claude";
import { assessFit } from "./fit";
import { gateReason, rank } from "./rank";
import { scoreBatch } from "./score";
import { pickSearcher } from "./search";
import { getSettings, startRun, type RunDeps } from "./run";
import { checkListing, urlKey } from "./verify";

type Db = PostgresJsDatabase<typeof schema>;

/** Live dependencies: the search engine and Claude, as the environment allows. */
export function liveDeps(): RunDeps {
  const claude = hasClaudeCredentials() ? claudeClient() : null;
  return { searcher: pickSearcher({ exaKey: env.EXA_API_KEY, claude }), claude };
}

export interface FinderStatus {
  search: "exa" | "claude" | null;
  scoring: boolean;
  hint: string | null;
}

export function finderStatus(): FinderStatus {
  const deps = liveDeps();
  return {
    search: deps.searcher?.provider ?? null,
    scoring: deps.claude !== null,
    hint: deps.claude
      ? null
      : deps.searcher
        ? "Add ANTHROPIC_API_KEY to .env and restart to score listings with Claude."
        : "Add ANTHROPIC_API_KEY (search and scoring) or EXA_API_KEY (search only) to .env, then restart.",
  };
}

/**
 * Add a posting the user found: check it now, save it as "saved", and score it
 * when Claude is available. Re-adding a known URL marks it saved again.
 */
export async function addListing(db: Db, url: string, title = "") {
  const settings = await getSettings(db);
  const now = new Date();
  const key = urlKey(url);
  const c = await checkListing({ url, title, label: "added" }, { now, maxAgeDays: settings.maxAgeDays });
  const { fit, reasons } = assessFit(c.title, c.excerpt, settings.location);
  const [row] = await db
    .insert(opportunities)
    .values({
      urlKey: key,
      url,
      title: c.title,
      employer: c.employer,
      excerpt: c.excerpt,
      sources: ["added"],
      verdict: c.verdict,
      verdictReason: c.reason,
      httpStatus: c.status,
      datePosted: c.datePosted,
      validThrough: c.validThrough,
      fit,
      fitReasons: reasons,
      status: "saved",
      statusChangedAt: now,
      firstSeenAt: now,
      lastCheckedAt: now,
    })
    .onConflictDoUpdate({
      target: opportunities.urlKey,
      set: { status: "saved", statusChangedAt: now, verdict: c.verdict, verdictReason: c.reason, lastCheckedAt: now },
    })
    .returning();

  const { claude } = liveDeps();
  if (claude && !row.answers) {
    try {
      const [res] = await scoreBatch(
        claude,
        { candidate: settings.candidate, priorities: settings.priorities, location: settings.location },
        [{ id: String(row.id), title: row.title, excerpt: row.excerpt }]
      );
      if (res) {
        const [scored] = await db
          .update(opportunities)
          .set({
            answers: res.answers,
            summary: res.summary,
            score: rank(res.answers),
            gate: gateReason(res.answers),
            scoredAt: new Date(),
          })
          .where(eq(opportunities.id, row.id))
          .returning();
        return scored;
      }
    } catch (err) {
      console.error("Scoring an added listing failed:", err);
    }
  }
  return row;
}

const SCHEDULE_CHECK_MS = 60 * 60_000;

/**
 * Search again on its own when the last search is older than the settings'
 * autoRunDays. Checks hourly; does nothing without a search engine.
 */
export function startOpportunityScheduler(db: Db): () => void {
  const tick = async () => {
    const settings = await getSettings(db);
    if (settings.autoRunDays <= 0 || settings.queries.length === 0) return;
    const deps = liveDeps();
    if (!deps.searcher) return;
    const [last] = await db
      .select()
      .from(opportunityRuns)
      .where(inArray(opportunityRuns.trigger, ["manual", "schedule"]))
      .orderBy(desc(opportunityRuns.startedAt))
      .limit(1);
    const dueAt = last ? last.startedAt.getTime() + settings.autoRunDays * 86_400_000 : 0;
    if (Date.now() >= dueAt) await startRun(db, deps, "schedule");
  };
  const run = () => tick().catch((err) => console.error("Opportunity schedule check failed:", err));
  // Give the server a minute to settle before the first check.
  const first = setTimeout(run, 60_000);
  const timer = setInterval(run, SCHEDULE_CHECK_MS);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
