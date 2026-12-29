import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { asc, eq } from "drizzle-orm";
import { setupTestDb } from "../backup/test-db";
import { monthlyReports, projects } from "../../db/schema/index";
import type { GitRunner } from "./git-stats";
import { parseBaseline, seedBaseline, type Baseline } from "./seed";

type Ctx = Awaited<ReturnType<typeof setupTestDb>>;
let ctx: Ctx;

const git: GitRunner = async (_cwd, args) =>
  args[0] === "config" ? "ben@example.com" : `\x1ea\x1f${new Date(2026, 4, 10).toISOString()}\x1fs\n\n300\t0\tsrc/a.ts\n100\t0\tsrc/a.test.ts\n`;
const broken: GitRunner = async () => { throw new Error("ENOENT"); };

beforeAll(async () => { ctx = await setupTestDb(); });
afterAll(async () => { await ctx.teardown(); });
beforeEach(async () => { await ctx.truncateAll(); });

async function project() {
  const [p] = await ctx.db.insert(projects).values({
    name: "Work", clientName: "T", rate: "1", repos: ["acme/core"], repoPaths: { "acme/core": "/core" },
  }).returning();
  return p;
}
const rows = (projectId: number) =>
  ctx.db.select().from(monthlyReports).where(eq(monthlyReports.projectId, projectId)).orderBy(asc(monthlyReports.month));

// Made-up numbers: the real baseline lives in a gitignored JSON file passed to the CLI.
const BASELINE: Baseline = {
  months: [
    { month: "2026-05-01", prsOpened: 20, reviewerComments: 100, commentsPerPr: 5, testShare: 0.1, claudeTaggedShare: 0 },
    { month: "2026-06-01", prsOpened: 10, reviewerComments: 30, commentsPerPr: 3, testShare: 0.3, claudeTaggedShare: 0.5 },
    { month: "2026-07-01", prsOpened: 12, reviewerComments: 24, commentsPerPr: 2, testShare: 0.4, claudeTaggedShare: 0.6 },
  ],
  periodThemes: [
    { month: "2026-05-01", counts: { wrong_layer: 9, naming: 4 } },
  ],
};

describe("parseBaseline", () => {
  it("accepts a valid baseline", () => {
    expect(parseBaseline(JSON.parse(JSON.stringify(BASELINE)))).toEqual(BASELINE);
  });
  it("rejects an unknown theme and a malformed month", () => {
    expect(() => parseBaseline({ months: [], periodThemes: [{ month: "2026-05-01", counts: { vibes: 1 } }] })).toThrow(/baseline/i);
    expect(() => parseBaseline({ months: [{ ...BASELINE.months[0], month: "May" }], periodThemes: [] })).toThrow(/baseline/i);
  });
});

describe("seedBaseline", () => {
  it("writes one seed row per baseline month, with period themes on the period's first month", async () => {
    const p = await project();
    expect(await seedBaseline(ctx.db, p.id, BASELINE, { git })).toEqual({ inserted: 3, skipped: 0 });
    const [may, jun, jul] = await rows(p.id);
    expect([may, jun, jul].map((r) => [r.month, r.source])).toEqual([["2026-05-01", "seed"], ["2026-06-01", "seed"], ["2026-07-01", "seed"]]);
    expect(may.metrics).toMatchObject({ prsOpened: 20, reviewerComments: 100, commentsPerPr: 5, claudeTaggedShare: 0, prsMerged: null, testShare: 0.25 });
    expect(jun.metrics.claudeTaggedShare).toBe(0.5);
    expect(may.themes).toMatchObject({ basis: "period", model: null, counts: { wrong_layer: 9, naming: 4 } });
    expect(may.themes?.counts.reinvented).toBeUndefined();
    expect(jun.themes).toBeNull();
  });

  it("is idempotent", async () => {
    const p = await project();
    await seedBaseline(ctx.db, p.id, BASELINE, { git });
    expect(await seedBaseline(ctx.db, p.id, BASELINE, { git })).toEqual({ inserted: 0, skipped: 3 });
  });

  it("never overwrites a generated report", async () => {
    const p = await project();
    await ctx.db.insert(monthlyReports).values({ projectId: p.id, month: "2026-07-01", source: "generated", metrics: {} as never, summaryMd: "real" });
    expect(await seedBaseline(ctx.db, p.id, BASELINE, { git })).toEqual({ inserted: 2, skipped: 1 });
    expect((await rows(p.id)).find((r) => r.month === "2026-07-01")!.summaryMd).toBe("real");
  });

  it("falls back to the baseline test share when git stats fail everywhere", async () => {
    const p = await project();
    await seedBaseline(ctx.db, p.id, BASELINE, { git: broken });
    const [may] = await rows(p.id);
    expect(may.metrics.testShare).toBe(0.1);
    expect(may.metrics.skippedRepos).toEqual(["acme/core"]);
  });
});
