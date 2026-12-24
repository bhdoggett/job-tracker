import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb } from "../backup/test-db";
import { opportunities, opportunityRuns, opportunitySettings } from "../../db/schema/index";
import { executeRun, getSettings, type RunDeps } from "./run";
import type { Searcher } from "./search";
import type { Fetcher } from "./verify";
import type { ScoreInput } from "./score";

type Ctx = Awaited<ReturnType<typeof setupTestDb>>;
let ctx: Ctx;
const NOW = new Date("2026-12-20T12:00:00Z");

const page = (title: string, datePosted: string | null, extra = "") =>
  `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", title, ...(datePosted ? { datePosted } : {}) })}</script><p>${title} ${extra}</p>`;

function fakeSearcher(results: Record<string, { url: string; title: string }[]>): Searcher {
  return {
    provider: "exa",
    search: async (q) => {
      const r = results[q.label];
      if (!r) throw new Error("boom");
      return r.map((x) => ({ ...x, label: q.label }));
    },
  };
}

const goodAnswers = { attention: 0.1, values_conflict: 0.1, location_fit: 0.9, single_posting: 0.95, impact: 0.8, creative: 0.3, values_fit: 0.8, resume_fit: 0.7 };

async function run(deps: Partial<RunDeps>, trigger: "manual" | "recheck" | "rescore" = "manual") {
  const [r] = await ctx.db.insert(opportunityRuns).values({ trigger }).returning();
  await executeRun(ctx.db, { searcher: null, claude: null, now: () => NOW, ...deps }, trigger, r.id);
  const [done] = await ctx.db.select().from(opportunityRuns).where(eq(opportunityRuns.id, r.id));
  return done;
}

beforeAll(async () => {
  ctx = await setupTestDb();
});
afterAll(async () => {
  await ctx.teardown();
});
beforeEach(async () => {
  await ctx.truncateAll();
  await getSettings(ctx.db);
  await ctx.db.update(opportunitySettings).set({
    queries: [{ label: "a", query: "junior dev" }, { label: "b", query: "web dev" }],
    location: "Arlington, Virginia",
  });
});

describe("executeRun", () => {
  it("searches, checks, saves and scores", async () => {
    const pages: Record<string, string> = {
      "https://j/1": page("Junior Web Developer", "2026-12-15", "nonprofit fighting poverty, remote"),
      "https://j/2": page("Senior Staff Engineer", "2026-12-15"),
      "https://j/3": "<p>This position has been filled</p>",
    };
    const fetcher: Fetcher = async (url) => ({ status: 200, html: pages[url] ?? "" });
    const scored: ScoreInput[][] = [];
    const done = await run({
      searcher: fakeSearcher({
        a: [{ url: "https://j/1", title: "Junior Web Developer" }, { url: "https://j/2", title: "Senior Staff Engineer" }],
        b: [{ url: "https://j/1", title: "Junior Web Developer" }, { url: "https://j/3", title: "Web Developer" }],
      }),
      fetcher,
      score: async (_p, batch) => {
        scored.push(batch);
        return batch.map((b) => ({ id: b.id, answers: goodAnswers, summary: "Good fit." }));
      },
    });
    expect(done).toMatchObject({ state: "succeeded", found: 3, added: 3, open: 2, closed: 1, unverified: 0, scored: 1 });

    const rows = await ctx.db.select().from(opportunities);
    const junior = rows.find((r) => r.url === "https://j/1")!;
    expect(junior).toMatchObject({ verdict: "open", fit: "strong", summary: "Good fit.", gate: null, status: "new" });
    expect(junior.score).toBeGreaterThan(0.5);
    expect(rows.find((r) => r.url === "https://j/2")!.fit).toBe("rejected");
    // Only the open, not-rejected listing was sent to Claude.
    expect(scored.flat().map((s) => s.title)).toEqual(["Junior Web Developer"]);
  });

  it("finds a known listing again without duplicating it, and rechecks it", async () => {
    const searcher = fakeSearcher({ a: [{ url: "https://j/1", title: "Junior Developer" }], b: [] });
    let html = page("Junior Developer", "2026-12-15");
    const fetcher: Fetcher = async () => ({ status: 200, html });
    await run({ searcher, fetcher });
    html = "<p>No longer accepting applications</p>";
    const second = await run({ searcher: fakeSearcher({ a: [], b: [{ url: "https://j/1?ref=b", title: "Junior Developer" }] }), fetcher });
    expect(second.added).toBe(0);
    const rows = await ctx.db.select().from(opportunities);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ verdict: "closed", sources: ["a", "b"], duplicates: ["https://j/1?ref=b"] });
  });

  it("keeps going when one search fails, and fails when all do", async () => {
    const fetcher: Fetcher = async () => ({ status: 200, html: page("Junior Developer", "2026-12-15") });
    const partial = await run({ searcher: fakeSearcher({ a: [{ url: "https://j/1", title: "Junior Developer" }] }), fetcher });
    expect(partial.state).toBe("succeeded");
    expect(partial.log.join("\n")).toMatch(/search "b" failed/);
    const all = await run({ searcher: fakeSearcher({}), fetcher });
    expect(all).toMatchObject({ state: "failed", error: "Every search failed; see the log." });
  });

  it("fails with a hint when no search engine is set up", async () => {
    const done = await run({ searcher: null });
    expect(done.state).toBe("failed");
    expect(done.error).toMatch(/ANTHROPIC_API_KEY/);
  });

  it("does not recheck dismissed or applied listings", async () => {
    const fetcher: Fetcher = async () => ({ status: 200, html: page("Junior Developer", "2026-12-15") });
    await run({ searcher: fakeSearcher({ a: [{ url: "https://j/1", title: "Junior Developer" }], b: [] }), fetcher });
    await ctx.db.update(opportunities).set({ status: "dismissed" });
    const calls: string[] = [];
    const done = await run({ fetcher: async (u) => (calls.push(u), { status: 404, html: "" }) }, "recheck");
    expect(done.state).toBe("succeeded");
    expect(calls).toEqual([]);
  });

  it("rescore clears and scores again", async () => {
    const fetcher: Fetcher = async () => ({ status: 200, html: page("Junior Developer", "2026-12-15") });
    const score = async (_p: unknown, batch: ScoreInput[]) => batch.map((b) => ({ id: b.id, answers: goodAnswers, summary: "v1" }));
    await run({ searcher: fakeSearcher({ a: [{ url: "https://j/1", title: "Junior Developer" }], b: [] }), fetcher, score });
    const again = await run(
      { score: async (_p, batch) => batch.map((b) => ({ id: b.id, answers: { ...goodAnswers, attention: 0.9 }, summary: "v2" })) },
      "rescore"
    );
    expect(again.scored).toBe(1);
    const [row] = await ctx.db.select().from(opportunities);
    expect(row).toMatchObject({ summary: "v2", gate: "attention business" });
  });
});
