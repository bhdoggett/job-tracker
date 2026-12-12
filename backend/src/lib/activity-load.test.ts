import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { setupTestDb } from "./backup/test-db";
import { projects } from "../db/schema/index";
import { loadActivity, localDayBounds } from "./activity";
import type { GitHostClient, HostCommit } from "./hosts/types";

type Ctx = Awaited<ReturnType<typeof setupTestDb>>;
let ctx: Ctx;
const DATE = "2026-12-03";
const { from } = localDayBounds(DATE);
const NOW = new Date(from.getTime() + 20 * 3_600_000);

function client(host: "github" | "bitbucket", commits: HostCommit[] | Error): GitHostClient & { calls: number } {
  const c = {
    host, calls: 0,
    me: async () => ({ id: "me", name: "Ben" }), listRepos: async () => [], listPullRequests: async () => [],
    getPullRequest: async () => null,
    listMyCommits: async () => { c.calls++; if (commits instanceof Error) throw commits; return commits; },
  };
  return c;
}

beforeAll(async () => { ctx = await setupTestDb(); });
afterAll(async () => { await ctx.teardown(); });
beforeEach(async () => {
  await ctx.truncateAll();
  await ctx.db.insert(projects).values({
    name: "P", clientName: "C", rate: "1",
    repos: ["theotech/spfio-core", "bhdoggett/job-tracker"],
    repoHosts: { "theotech/spfio-core": "bitbucket", "bhdoggett/job-tracker": "github" },
  });
});

describe("loadActivity", () => {
  it("lists a failing host as unavailable and still returns the other host's commits", async () => {
    const gh = client("github", [{ host: "github", repo: "bhdoggett/job-tracker", sha: "1", message: "feat: x", url: "u", at: new Date(from.getTime() + 3_600_000), branch: null }]);
    const bb = client("bitbucket", new Error("HTTP 500"));
    const r = await loadActivity(ctx.db, { github: gh, bitbucket: bb }, DATE, NOW);
    expect(r.unavailable).toEqual(["bitbucket"]);
    expect(r.items.map((i) => i.title)).toEqual(["feat: x"]);
  });

  it("tags each item with the project that links its repo", async () => {
    // Another day, so the commit cache from the test above doesn't answer.
    const day = localDayBounds("2026-12-02").from;
    const gh = client("github", [{ host: "github", repo: "bhdoggett/job-tracker", sha: "1", message: "feat: x", url: "u", at: new Date(day.getTime() + 3_600_000), branch: null }]);
    const r = await loadActivity(ctx.db, { github: gh, bitbucket: client("bitbucket", []) }, "2026-12-02", NOW);
    expect(r.items[0]).toMatchObject({ projectName: "P", projectId: expect.any(Number) });
  });

  it("caches a repo's commits for the day", async () => {
    const gh = client("github", []);
    await loadActivity(ctx.db, { github: gh }, "2026-12-01", NOW);
    await loadActivity(ctx.db, { github: gh }, "2026-12-01", new Date(NOW.getTime() + 60_000));
    expect(gh.calls).toBe(1);
  });
});
