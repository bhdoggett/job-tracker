import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { setupTestDb } from "./backup/test-db";
import { projects, tasks, pullRequests, taskPullRequests } from "../db/schema/index";
import { linkTaskToPr } from "./agent-pr";
import type { GitHostClient, HostPr } from "./hosts/types";

type Ctx = Awaited<ReturnType<typeof setupTestDb>>;
let ctx: Ctx;
const NOW = new Date("2026-12-04T12:00:00Z");
const ref = { host: "bitbucket" as const, repo: "theotech/spfio-core", number: 1544 };
const hostPr: HostPr = {
  ...ref, title: "share saveDoc", url: "https://bb/1544", state: "merged", authorIsMe: true, approvedByMe: false,
  approvedAt: null, sourceBranch: "refactor/x", createdAt: NOW, updatedAt: NOW, closedAt: NOW,
};
const client = (impl: GitHostClient["getPullRequest"]): GitHostClient => ({
  host: "bitbucket", me: async () => ({ id: "me", name: "Ben" }), listRepos: async () => [],
  listPullRequests: async () => [], getPullRequest: impl, listMyCommits: async () => [],
});

let taskId: number;
beforeAll(async () => { ctx = await setupTestDb(); });
afterAll(async () => { await ctx.teardown(); });
beforeEach(async () => {
  await ctx.truncateAll();
  const [p] = await ctx.db.insert(projects).values({ name: "Spfio", clientName: "T", rate: "1", repos: ["theotech/spfio-core"] }).returning();
  taskId = (await ctx.db.insert(tasks).values({ projectId: p.id, title: "follow-up" }).returning())[0].id;
});

describe("linkTaskToPr", () => {
  it("links to an already-synced PR as 'origin' without calling the host", async () => {
    await ctx.db.insert(pullRequests).values({ ...ref, title: "t", url: "u", state: "open", createdAtHost: NOW, updatedAtHost: NOW });
    let called = false;
    const r = await linkTaskToPr(ctx.db, { bitbucket: client(async () => { called = true; return null; }) }, taskId, ref, NOW);
    expect(called).toBe(false);
    expect(r).toMatchObject({ linked: true, error: null, pullRequest: { number: 1544 } });
    expect((await ctx.db.select().from(taskPullRequests)).map((l) => l.kind)).toEqual(["origin"]);
  });

  it("fetches a PR that isn't synced yet, stores it and links it", async () => {
    const r = await linkTaskToPr(ctx.db, { bitbucket: client(async () => hostPr) }, taskId, ref, NOW);
    expect(r).toMatchObject({ linked: true, pullRequest: { number: 1544, state: "merged" } });
    expect(await ctx.db.select().from(pullRequests)).toHaveLength(1);
  });

  it("reports why it couldn't link, without failing", async () => {
    const noHost = await linkTaskToPr(ctx.db, {}, taskId, ref, NOW);
    expect(noHost).toMatchObject({ linked: false, pullRequest: null });
    expect(noHost.error).toContain("bitbucket");
    const missing = await linkTaskToPr(ctx.db, { bitbucket: client(async () => null) }, taskId, ref, NOW);
    expect(missing).toMatchObject({ linked: false, error: "PR not found on bitbucket" });
    const failing = await linkTaskToPr(ctx.db, { bitbucket: client(async () => { throw new Error("HTTP 500"); }) }, taskId, ref, NOW);
    expect(failing).toMatchObject({ linked: false, error: "HTTP 500" });
    expect(await ctx.db.select().from(taskPullRequests)).toHaveLength(0);
  });

  it("links as 'work' when asked, upgrading an existing 'found in' link", async () => {
    const [pr] = await ctx.db.insert(pullRequests).values({ ...ref, title: "t", url: "u", state: "open", createdAtHost: NOW, updatedAtHost: NOW }).returning();
    await ctx.db.insert(taskPullRequests).values({ taskId, pullRequestId: pr.id, kind: "origin" });
    const r = await linkTaskToPr(ctx.db, {}, taskId, ref, NOW, "work");
    expect(r).toMatchObject({ linked: true, pullRequest: { number: 1544, linkKind: "work" } });
    expect((await ctx.db.select().from(taskPullRequests)).map((l) => l.kind)).toEqual(["work"]);
  });
});
