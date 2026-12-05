import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb } from "./backup/test-db";
import { projects, tasks, pullRequests, taskPullRequests } from "../db/schema/index";
import { syncPullRequests, autoLinkTasks, getIntegrationStatus } from "./pr-sync";
import { HostAuthError, type GitHostClient, type HostPr } from "./hosts/types";

type Ctx = Awaited<ReturnType<typeof setupTestDb>>;
let ctx: Ctx;
const NOW = new Date("2026-12-04T12:00:00Z");

const pr = (over: Partial<HostPr>): HostPr => ({
  host: "bitbucket", repo: "theotech/spfio-core", number: 1544, title: "share saveDoc", url: "https://bb/1544",
  state: "open", authorIsMe: true, approvedByMe: false, approvedAt: null, sourceBranch: "refactor/x",
  createdAt: new Date("2026-12-01T00:00:00Z"), updatedAt: new Date("2026-12-02T00:00:00Z"), closedAt: null, ...over,
});

function fakeClient(host: "github" | "bitbucket", byRepo: Record<string, HostPr[] | Error>): GitHostClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    host, calls,
    me: async () => ({ id: "me", name: `Ben on ${host}` }),
    listRepos: async () => [],
    listPullRequests: async (repo, since) => {
      calls.push(`${repo}@${since.toISOString().slice(0, 10)}`);
      const v = byRepo[repo] ?? [];
      if (v instanceof Error) throw v;
      return v;
    },
    getPullRequest: async () => null,
    listMyCommits: async () => [],
  };
}

async function project(over: Partial<typeof projects.$inferInsert>) {
  const [p] = await ctx.db.insert(projects).values({ name: "P", clientName: "C", rate: "100", ...over }).returning();
  return p;
}

beforeAll(async () => { ctx = await setupTestDb(); });
afterAll(async () => { await ctx.teardown(); });
beforeEach(async () => { await ctx.truncateAll(); });

describe("syncPullRequests", () => {
  it("syncs PRs only for active projects' repos with a known host, 60 days back", async () => {
    await project({ repos: ["theotech/spfio-core", "o/unknown"], repoHosts: { "theotech/spfio-core": "bitbucket" } });
    await project({ status: "completed", repos: ["theotech/old"], repoHosts: { "theotech/old": "bitbucket" } });
    const bb = fakeClient("bitbucket", { "theotech/spfio-core": [pr({})], "theotech/old": [pr({ repo: "theotech/old", number: 1 })] });

    const results = await syncPullRequests(ctx.db, { bitbucket: bb }, NOW);

    expect(bb.calls).toEqual(["theotech/spfio-core@2026-10-05"]);
    expect(results).toEqual([{ host: "bitbucket", ok: true, error: null, prs: 1 }]);
    const rows = await ctx.db.select().from(pullRequests);
    expect(rows.map((r) => [r.repo, r.number, r.state])).toEqual([["theotech/spfio-core", 1544, "open"]]);
  });

  it("updates PRs in place and keeps a dismissal", async () => {
    await project({ repos: ["theotech/spfio-core"], repoHosts: { "theotech/spfio-core": "bitbucket" } });
    await syncPullRequests(ctx.db, { bitbucket: fakeClient("bitbucket", { "theotech/spfio-core": [pr({})] }) }, NOW);
    await ctx.db.update(pullRequests).set({ dismissedAt: NOW });

    await syncPullRequests(ctx.db, {
      bitbucket: fakeClient("bitbucket", { "theotech/spfio-core": [pr({ title: "renamed", state: "merged", closedAt: NOW })] }),
    }, NOW);

    const rows = await ctx.db.select().from(pullRequests);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: "renamed", state: "merged" });
    expect(rows[0].dismissedAt).not.toBeNull();
  });

  it("records an auth failure for one host and still syncs the other", async () => {
    await project({
      repos: ["theotech/spfio-core", "bhdoggett/job-tracker"],
      repoHosts: { "theotech/spfio-core": "bitbucket", "bhdoggett/job-tracker": "github" },
    });
    const bb = fakeClient("bitbucket", { "theotech/spfio-core": new HostAuthError("Bitbucket rejected the API key") });
    const gh = fakeClient("github", { "bhdoggett/job-tracker": [pr({ host: "github", repo: "bhdoggett/job-tracker", number: 7 })] });

    const results = await syncPullRequests(ctx.db, { bitbucket: bb, github: gh }, NOW);

    expect(results).toContainEqual({ host: "bitbucket", ok: false, error: "Bitbucket rejected the API key", prs: 0 });
    expect(results).toContainEqual({ host: "github", ok: true, error: null, prs: 1 });
    expect((await ctx.db.select().from(pullRequests)).map((r) => r.number)).toEqual([7]);
    const status = getIntegrationStatus();
    expect(status.find((s) => s.host === "bitbucket")).toMatchObject({ connected: false, lastError: "Bitbucket rejected the API key" });
    expect(status.find((s) => s.host === "github")).toMatchObject({ connected: true, account: "Ben on github" });
  });

  it("keeps the first merge time when a later sync sees a newer closedAt", async () => {
    await project({ repos: ["theotech/spfio-core"], repoHosts: { "theotech/spfio-core": "bitbucket" } });
    const merged = new Date("2026-12-01T10:00:00Z");
    await syncPullRequests(ctx.db, { bitbucket: fakeClient("bitbucket", { "theotech/spfio-core": [pr({ state: "merged", closedAt: merged })] }) }, NOW);
    // A comment after the merge bumps Bitbucket's updated_on, which the client reports as closedAt.
    await syncPullRequests(ctx.db, {
      bitbucket: fakeClient("bitbucket", { "theotech/spfio-core": [pr({ state: "merged", closedAt: new Date("2026-12-03T10:00:00Z") })] }),
    }, NOW);
    const [row] = await ctx.db.select().from(pullRequests);
    expect(row.closedAt?.toISOString()).toBe(merged.toISOString());
  });

  it("reports a missing host as not connected with a hint", async () => {
    await syncPullRequests(ctx.db, {}, NOW);
    const bb = getIntegrationStatus().find((s) => s.host === "bitbucket");
    expect(bb).toMatchObject({ connected: false });
    expect(bb?.hint).toContain("BITBUCKET_API_KEY");
  });

  it("shares one run between concurrent callers", async () => {
    await project({ repos: ["theotech/spfio-core"], repoHosts: { "theotech/spfio-core": "bitbucket" } });
    const bb = fakeClient("bitbucket", { "theotech/spfio-core": [pr({})] });
    await Promise.all([syncPullRequests(ctx.db, { bitbucket: bb }, NOW), syncPullRequests(ctx.db, { bitbucket: bb }, NOW)]);
    expect(bb.calls).toHaveLength(1);
  });
});

describe("autoLinkTasks", () => {
  it("links a task whose source_ref names a synced PR, once", async () => {
    const p = await project({ repos: ["theotech/spfio-core"], repoHosts: { "theotech/spfio-core": "bitbucket" } });
    const [t] = await ctx.db.insert(tasks).values({ projectId: p.id, title: "follow-up", sourceRef: "refactor/x (spfio-core PR 1544)" }).returning();
    await syncPullRequests(ctx.db, { bitbucket: fakeClient("bitbucket", { "theotech/spfio-core": [pr({})] }) }, NOW);

    expect(await autoLinkTasks(ctx.db, NOW)).toBe(1);
    expect((await ctx.db.select().from(taskPullRequests)).map((l) => l.kind)).toEqual(["origin"]);
    const [after] = await ctx.db.select().from(tasks).where(eq(tasks.id, t.id));
    expect(after.prAutoLinkedAt).not.toBeNull();

    // Ben unlinks it; later runs must not bring the link back.
    await ctx.db.delete(taskPullRequests);
    await autoLinkTasks(ctx.db, NOW);
    expect(await ctx.db.select().from(taskPullRequests)).toHaveLength(0);
  });

  it("retries tasks whose PR is not synced yet, and marks unmatched tasks done", async () => {
    const p = await project({ repos: ["theotech/spfio-core"], repoHosts: { "theotech/spfio-core": "bitbucket" } });
    const [waiting] = await ctx.db.insert(tasks).values({ projectId: p.id, title: "a", sourceRef: "spfio-core PR 9" }).returning();
    const [plain] = await ctx.db.insert(tasks).values({ projectId: p.id, title: "b", sourceRef: "feat/branch" }).returning();

    await autoLinkTasks(ctx.db, NOW);
    const rows = await ctx.db.select().from(tasks);
    expect(rows.find((r) => r.id === waiting.id)?.prAutoLinkedAt).toBeNull();
    expect(rows.find((r) => r.id === plain.id)?.prAutoLinkedAt).not.toBeNull();

    await syncPullRequests(ctx.db, { bitbucket: fakeClient("bitbucket", { "theotech/spfio-core": [pr({ number: 9 })] }) }, NOW);
    expect(await autoLinkTasks(ctx.db, NOW)).toBe(1);
  });
});
