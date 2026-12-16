import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb } from "../backup/test-db";
import { monthlyReports, progressLogs, projects, pullRequests, timeEntries } from "../../db/schema/index";
import type { GitHostClient, HostComment } from "../hosts/types";
import type { GitRunner } from "./git-stats";
import type { ThemesClient } from "./themes";
import { THEME_KEYS } from "@job-tracker/shared";
import { generateReport } from "./generate";

type Ctx = Awaited<ReturnType<typeof setupTestDb>>;
let ctx: Ctx;
const MONTH = "2026-12-01";
const NOW = new Date(2027, 0, 1, 0, 10);

const prRow = (over: Partial<typeof pullRequests.$inferInsert>) => ({
  host: "bitbucket" as const, repo: "theotech/spfio-core", number: 1, title: "t", url: "https://x/pr", state: "open" as const,
  authorIsMe: true, approvedByMe: false, createdAtHost: new Date(2026, 11, 3), updatedAtHost: new Date(2026, 11, 4), ...over,
});
const comment = (n: number, over: Partial<HostComment> = {}): HostComment => ({
  id: `bb:${n}`, authorIsMe: false, authorIsBot: false, text: `comment ${n}`, createdAt: new Date(2026, 11, 5),
  isReply: false, deleted: false, url: `https://x/c${n}`, ...over,
});
function hostClient(byPr: Record<number, HostComment[] | Error>): GitHostClient {
  return {
    listPullRequestComments: async (_repo: string, number: number) => {
      const v = byPr[number] ?? [];
      if (v instanceof Error) throw v;
      return v;
    },
  } as unknown as GitHostClient;
}
const git: GitRunner = async (_cwd, args) =>
  args[0] === "config" ? "ben@example.com" : `\x1ea\x1f2026-12-02T10:00:00Z\x1fs\n\n300\t0\tsrc/a.ts\n100\t0\tsrc/a.test.ts\n`;
function themesClient() {
  let calls = 0;
  const client = {
    beta: { messages: { parse: async () => {
      calls++;
      return { stop_reason: "end_turn", parsed_output: {
        assignments: [{ commentId: "c1", theme: "wrong_layer" }], aiInventionIds: [], selfReviewIds: [], goalsNote: "- note",
        summary: "Fine month.", concerns: [], improvements: [], retrospectiveNote: "",
        nextGoals: [{ text: "Read 3 teammate PRs", metric: "weeks_with_teammate_read", direction: "at_least", target: 3 }],
      } };
    } } },
  } as unknown as ThemesClient;
  return { client, calls: () => calls };
}

const ZERO_COUNTS = Object.fromEntries(THEME_KEYS.map((k) => [k, 0]));
const failingThemes = { beta: { messages: { parse: async () => { throw new Error("offline"); } } } } as unknown as ThemesClient;

beforeAll(async () => { ctx = await setupTestDb(); });
afterAll(async () => { await ctx.teardown(); });
beforeEach(async () => { await ctx.truncateAll(); });

async function project() {
  const [p] = await ctx.db.insert(projects).values({
    name: "Spfio: Ongoing", clientName: "T", rate: "1", repos: ["theotech/spfio-core"],
    repoPaths: { "theotech/spfio-core": "/core" }, repoHosts: { "theotech/spfio-core": "bitbucket" }, progressReport: true,
  }).returning();
  return p;
}

describe("generateReport", () => {
  it("saves metrics, themes and summary as a generated row", async () => {
    const p = await project();
    await ctx.db.insert(pullRequests).values([
      prRow({ number: 1, state: "merged", closedAt: new Date(2026, 11, 10) }),
      prRow({ number: 2 }),
      prRow({ number: 3, repo: "someone/else" }),
    ]);
    await ctx.db.insert(timeEntries).values({ projectId: p.id, startedAt: new Date(2026, 11, 2, 9), endedAt: new Date(2026, 11, 2, 11), durationMin: 120 });
    await ctx.db.insert(progressLogs).values({ projectId: p.id, kind: "read_teammate_pr", loggedOn: "2026-12-07" });
    const themes = themesClient();

    const report = await generateReport(ctx.db, p.id, MONTH, {
      clients: { bitbucket: hostClient({ 1: [comment(1), comment(2, { authorIsMe: true, text: "[CLAUDE]: done" })], 2: [] }) },
      themesClient: themes.client, git, now: NOW,
    });

    expect(report).toMatchObject({ projectId: p.id, month: MONTH, source: "generated", themesError: null });
    expect(report.metrics).toMatchObject({
      prsOpened: 2, prsMerged: 1, reviewerComments: 1, claudeTaggedShare: 1, testShare: 0.25, hours: 2, teammatePrsRead: 1,
    });
    expect(report.themes?.counts).toEqual({ ...ZERO_COUNTS, wrong_layer: 1 });
    expect(report.summaryMd).toContain("December 2026");
    expect(themes.calls()).toBe(1);
  });

  it("replaces a seed row for the month", async () => {
    const p = await project();
    const [seed] = await ctx.db.insert(monthlyReports).values({
      projectId: p.id, month: MONTH, source: "seed", metrics: {} as never, summaryMd: "seed",
    }).returning();
    const report = await generateReport(ctx.db, p.id, MONTH, { clients: {}, themesClient: themesClient().client, git, now: NOW });
    expect(report.id).toBe(seed.id);
    expect(report.source).toBe("generated");
    expect(await ctx.db.select().from(monthlyReports).where(eq(monthlyReports.projectId, p.id))).toHaveLength(1);
  });

  it("saves numbers without themes when there is no API key", async () => {
    const p = await project();
    await ctx.db.insert(pullRequests).values(prRow({ number: 1 }));
    const report = await generateReport(ctx.db, p.id, MONTH, {
      clients: { bitbucket: hostClient({ 1: [comment(1)] }) }, themesClient: null, git, now: NOW,
    });
    expect(report.themes).toBeNull();
    expect(report.themesError).toBe("ANTHROPIC_API_KEY is not set");
    expect(report.metrics.reviewerComments).toBe(1);
  });

  it("counts a PR whose comments failed to load and still saves", async () => {
    const p = await project();
    await ctx.db.insert(pullRequests).values([prRow({ number: 1 }), prRow({ number: 2 })]);
    const report = await generateReport(ctx.db, p.id, MONTH, {
      clients: { bitbucket: hostClient({ 1: new Error("Bitbucket rate limit (HTTP 429)"), 2: [comment(3)] }) },
      themesClient: themesClient().client, git, now: NOW,
    });
    expect(report.metrics.unfetchedPrs).toBe(1);
    expect(report.metrics.reviewerComments).toBe(1);
  });

  it("makes no Claude call for a month with no activity", async () => {
    const p = await project();
    const themes = themesClient();
    const idleGit: GitRunner = async (_cwd, args) => (args[0] === "config" ? "ben@example.com" : "");
    const report = await generateReport(ctx.db, p.id, MONTH, { clients: {}, themesClient: themes.client, git: idleGit, now: NOW });
    expect(themes.calls()).toBe(0);
    expect(report.narrative?.summary).toBe("No activity this month.");
    expect(report.metrics.prsOpened).toBe(0);
    expect(report.themes?.counts).toEqual(ZERO_COUNTS);
  });

  it("checks the previous report's goals, else the default goals, and stores the narrative", async () => {
    const p = await project();
    await ctx.db.insert(pullRequests).values([prRow({ number: 1 }), prRow({ number: 9, createdAtHost: new Date(2026, 10, 5) })]);
    const deps = (themes: ThemesClient | null) => ({
      clients: { bitbucket: hostClient({ 1: [comment(1)], 9: [comment(9)] }) }, themesClient: themes, git, now: NOW,
    });

    const first = await generateReport(ctx.db, p.id, "2026-11-01", deps(themesClient().client));
    expect(first.narrative?.retrospective.map((r) => r.goal.metric)).toContain("goal1_themes"); // defaults
    expect(first.narrative?.nextGoals).toHaveLength(1);

    await ctx.db.insert(progressLogs).values([
      { projectId: p.id, kind: "read_teammate_pr", loggedOn: "2026-12-01" },
      { projectId: p.id, kind: "read_teammate_pr", loggedOn: "2026-12-08" },
    ]);
    const dec = await generateReport(ctx.db, p.id, MONTH, deps(null));
    expect(dec.narrative?.retrospective).toEqual([{
      goal: { text: "Read 3 teammate PRs", metric: "weeks_with_teammate_read", direction: "at_least", target: 3 }, actual: 2, met: false,
    }]);
    expect(dec.narrative?.summary).toBe("");
    expect(dec.summaryMd).toContain("Read 3 teammate PRs");
  });

  it("keeps the stored themes and write-up when the Claude call fails", async () => {
    const p = await project();
    await ctx.db.insert(pullRequests).values(prRow({ number: 1 }));
    const goal = { text: "Read 3", metric: "weeks_with_teammate_read" as const, direction: "at_least" as const, target: 3 };
    await ctx.db.insert(monthlyReports).values({
      projectId: p.id, month: MONTH, source: "generated", metrics: {} as never, summaryMd: "old",
      themes: { basis: "month", model: "m", counts: { naming: 2 }, quotes: [], aiInventionFlags: [], selfReviewAsks: [], goalsNote: "" },
      narrative: { summary: "Good month.", concerns: [], improvements: [], nextGoals: [goal], retrospective: [], retrospectiveNote: "" },
    });
    const report = await generateReport(ctx.db, p.id, MONTH, {
      clients: { bitbucket: hostClient({ 1: [comment(1)] }) }, themesClient: failingThemes, git, now: NOW,
    });
    expect(report.themesError).toBe("Claude API call failed: offline");
    expect(report.themes?.counts).toEqual({ naming: 2 });
    expect(report.narrative?.summary).toBe("Good month.");
    expect(report.narrative?.nextGoals).toEqual([goal]);
    expect(report.metrics.reviewerComments).toBe(1);
  });

  it("keeps a seed row as the baseline when there is no API key", async () => {
    const p = await project();
    await ctx.db.insert(pullRequests).values(prRow({ number: 1 }));
    await ctx.db.insert(monthlyReports).values({
      projectId: p.id, month: MONTH, source: "seed", metrics: {} as never, summaryMd: "seed",
      themes: { basis: "period", model: null, counts: { wrong_layer: 14 }, quotes: [], aiInventionFlags: [], selfReviewAsks: [], goalsNote: "" },
    });
    const report = await generateReport(ctx.db, p.id, MONTH, {
      clients: { bitbucket: hostClient({ 1: [comment(1)] }) }, themesClient: null, git, now: NOW,
    });
    expect(report.source).toBe("seed");
    expect(report.themes).toMatchObject({ basis: "period", counts: { wrong_layer: 14 } });
    expect(report.themesError).toBe("ANTHROPIC_API_KEY is not set");
    expect(report.metrics.prsOpened).toBe(1);
  });
});
