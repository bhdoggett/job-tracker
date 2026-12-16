import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { setupTestDb } from "../backup/test-db";
import { monthlyReports, projects } from "../../db/schema/index";
import type { GitRunner } from "./git-stats";
import { ensureMonthlyReports, generateOnce, needsBuild } from "./schedule";
import { generateReport } from "./generate";

type Ctx = Awaited<ReturnType<typeof setupTestDb>>;
let ctx: Ctx;
const git: GitRunner = async () => "";

describe("needsBuild", () => {
  const DEC = "2026-12-01";
  it("builds when missing, seeded, or generated before the month ended", () => {
    expect(needsBuild(null, DEC)).toBe(true);
    expect(needsBuild({ source: "seed", generatedAt: new Date(2027, 0, 5).toISOString() }, DEC)).toBe(true);
    expect(needsBuild({ source: "generated", generatedAt: new Date(2026, 11, 15).toISOString() }, DEC)).toBe(true);
  });
  it("leaves a complete generated report alone, even one with a themes error", () => {
    expect(needsBuild({ source: "generated", generatedAt: new Date(2027, 0, 1, 0, 10).toISOString() }, DEC)).toBe(false);
  });
});

describe("generateOnce", () => {
  it("shares one run between concurrent calls for the same project and month", async () => {
    let runs = 0;
    const run = async () => {
      runs++;
      await new Promise((r) => setTimeout(r, 10));
      return { id: 1 } as never;
    };
    const deps = { clients: {}, themesClient: null };
    const [a, b] = await Promise.all([
      generateOnce(null as never, 1, "2026-12-01", deps, run),
      generateOnce(null as never, 1, "2026-12-01", deps, run),
    ]);
    expect(runs).toBe(1);
    expect(a).toBe(b);
    await generateOnce(null as never, 1, "2026-12-01", deps, run);
    expect(runs).toBe(2);
  });
});

describe("ensureMonthlyReports", () => {
  beforeAll(async () => { ctx = await setupTestDb(); });
  afterAll(async () => { await ctx.teardown(); });
  beforeEach(async () => { await ctx.truncateAll(); });

  it("builds last month only for opted-in projects, once", async () => {
    const [on] = await ctx.db.insert(projects).values({ name: "On", clientName: "T", rate: "1", progressReport: true }).returning();
    await ctx.db.insert(projects).values({ name: "Off", clientName: "T", rate: "1" });
    const deps = { clients: {}, themesClient: null, git, now: new Date(2027, 0, 1, 0, 10) };

    expect(await ensureMonthlyReports(ctx.db, deps)).toBe(1);
    const rows = await ctx.db.select().from(monthlyReports);
    expect(rows.map((r) => [r.projectId, r.month])).toEqual([[on.id, "2026-12-01"]]);

    expect(await ensureMonthlyReports(ctx.db, deps)).toBe(0);
  });

  it("skips archived and completed projects", async () => {
    await ctx.db.insert(projects).values({ name: "Done", clientName: "T", rate: "1", progressReport: true, status: "completed" });
    expect(await ensureMonthlyReports(ctx.db, { clients: {}, themesClient: null, git, now: new Date(2027, 0, 2) })).toBe(0);
  });

  it("tries a failing project once per process and still builds the others", async () => {
    const [bad] = await ctx.db.insert(projects).values({ name: "Bad", clientName: "T", rate: "1", progressReport: true }).returning();
    await ctx.db.insert(projects).values({ name: "Good", clientName: "T", rate: "1", progressReport: true });
    const runs: number[] = [];
    const run: typeof generateReport = async (db, id, month, deps) => {
      runs.push(id);
      if (id === bad.id) throw new Error("db dropped");
      return generateReport(db, id, month, deps);
    };
    const deps = { clients: {}, themesClient: null, git, now: new Date(2026, 10, 1, 0, 10) };
    expect(await ensureMonthlyReports(ctx.db, deps, run)).toBe(1);
    expect(await ensureMonthlyReports(ctx.db, deps, run)).toBe(0);
    expect(runs.filter((id) => id === bad.id)).toHaveLength(1);
  });

  it("waits while a host the project uses failed to sync", async () => {
    await ctx.db.insert(projects).values({
      name: "BB", clientName: "T", rate: "1", progressReport: true, repos: ["w/r"], repoHosts: { "w/r": "bitbucket" },
    });
    const now = new Date(2026, 9, 1, 0, 10);
    expect(await ensureMonthlyReports(ctx.db, { clients: {}, themesClient: null, git, now, failedHosts: new Set(["bitbucket" as const]) })).toBe(0);
    expect(await ensureMonthlyReports(ctx.db, { clients: {}, themesClient: null, git, now })).toBe(1);
  });
});
