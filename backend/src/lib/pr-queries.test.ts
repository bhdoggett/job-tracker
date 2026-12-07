import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { setupTestDb } from "./backup/test-db";
import { projects, tasks, pullRequests, taskPullRequests } from "../db/schema/index";
import { prsForTask, todayPrData, unlinkedPrsForProject } from "./pr-queries";

type Ctx = Awaited<ReturnType<typeof setupTestDb>>;
let ctx: Ctx;
const NOW = new Date("2026-12-04T12:00:00Z");

const prRow = (over: Partial<typeof pullRequests.$inferInsert>) => ({
  host: "bitbucket" as const, repo: "theotech/spfio-core", number: 1, title: "t", url: "u", state: "open" as const,
  authorIsMe: true, approvedByMe: false, createdAtHost: NOW, updatedAtHost: NOW, ...over,
});

beforeAll(async () => { ctx = await setupTestDb(); });
afterAll(async () => { await ctx.teardown(); });
beforeEach(async () => { await ctx.truncateAll(); });

describe("todayPrData", () => {
  it("lists unlinked PRs with their active project, newest first, and merged-PR tasks", async () => {
    const [p] = await ctx.db.insert(projects).values({ name: "Spfio", clientName: "T", rate: "1", repos: ["theotech/spfio-core"] }).returning();
    await ctx.db.insert(projects).values({ name: "Old", clientName: "T", rate: "1", status: "completed", repos: ["theotech/old"] });
    const [a, b, , d] = await ctx.db.insert(pullRequests).values([
      prRow({ number: 1, updatedAtHost: new Date("2026-12-01T00:00:00Z") }),
      prRow({ number: 2, updatedAtHost: new Date("2026-12-03T00:00:00Z") }),
      prRow({ repo: "theotech/old", number: 3 }),
      prRow({ number: 4, state: "merged", closedAt: new Date("2026-12-02T00:00:00Z") }),
    ]).returning();
    const [t] = await ctx.db.insert(tasks).values({ projectId: p.id, title: "ship it" }).returning();
    await ctx.db.insert(taskPullRequests).values({ taskId: t.id, pullRequestId: d.id });

    const data = await todayPrData(ctx.db, NOW);

    expect(data.unlinkedPrs.map((x) => x.number)).toEqual([2, 1]);
    expect(data.unlinkedPrs[0]).toMatchObject({ id: b.id, projectId: p.id, projectName: "Spfio" });
    expect(a.id).toBeDefined();
    expect(data.mergedOpenTasks.map((x) => [x.title, x.projectName, x.pullRequests.map((pr) => pr.number)])).toEqual([["ship it", "Spfio", [4]]]);
  });

  it("ignores 'found in' links: the PR still needs a task and no merged prompt is offered", async () => {
    const [p] = await ctx.db.insert(projects).values({ name: "Spfio", clientName: "T", rate: "1", repos: ["theotech/spfio-core"] }).returning();
    const [pr] = await ctx.db.insert(pullRequests).values(prRow({ number: 1544, state: "merged", closedAt: new Date("2026-12-03T00:00:00Z") })).returning();
    const [t] = await ctx.db.insert(tasks).values({ projectId: p.id, title: "follow-up" }).returning();
    await ctx.db.insert(taskPullRequests).values({ taskId: t.id, pullRequestId: pr.id, kind: "origin" });

    const data = await todayPrData(ctx.db, NOW);

    expect(data.unlinkedPrs.map((x) => x.number)).toEqual([1544]);
    expect(data.mergedOpenTasks).toEqual([]);
  });
});

describe("prsForTask", () => {
  it("returns the task's linked PRs", async () => {
    const [p] = await ctx.db.insert(projects).values({ name: "Spfio", clientName: "T", rate: "1", repos: ["theotech/spfio-core"] }).returning();
    const [pr] = await ctx.db.insert(pullRequests).values(prRow({ number: 9 })).returning();
    const [t] = await ctx.db.insert(tasks).values({ projectId: p.id, title: "x" }).returning();
    await ctx.db.insert(taskPullRequests).values({ taskId: t.id, pullRequestId: pr.id });
    expect((await prsForTask(ctx.db, t.id)).map((x) => [x.number, x.projectName, x.linkKind])).toEqual([[9, "Spfio", "work"]]);
  });
});

describe("unlinkedPrsForProject", () => {
  it("returns only that project's PRs that still need a task", async () => {
    const [p] = await ctx.db.insert(projects).values({ name: "Spfio", clientName: "T", rate: "1", repos: ["theotech/spfio-core"] }).returning();
    const [q] = await ctx.db.insert(projects).values({ name: "Other", clientName: "T", rate: "1", repos: ["me/other"] }).returning();
    const [, covered] = await ctx.db.insert(pullRequests).values([
      prRow({ number: 1 }),
      prRow({ number: 2 }),
      prRow({ repo: "me/other", number: 3 }),
    ]).returning();
    const [t] = await ctx.db.insert(tasks).values({ projectId: p.id, title: "x" }).returning();
    await ctx.db.insert(taskPullRequests).values({ taskId: t.id, pullRequestId: covered.id, kind: "work" });

    expect((await unlinkedPrsForProject(ctx.db, p.id, NOW)).map((x) => x.number)).toEqual([1]);
    expect((await unlinkedPrsForProject(ctx.db, q.id, NOW)).map((x) => x.number)).toEqual([3]);
  });
});
