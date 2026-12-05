import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { setupTestDb } from "./backup/test-db";
import { projects, tasks, pullRequests, taskPullRequests } from "../db/schema/index";
import { linkAsWork } from "./pr-links";

type Ctx = Awaited<ReturnType<typeof setupTestDb>>;
let ctx: Ctx;
const NOW = new Date("2026-12-04T12:00:00Z");

beforeAll(async () => { ctx = await setupTestDb(); });
afterAll(async () => { await ctx.teardown(); });
beforeEach(async () => { await ctx.truncateAll(); });

describe("linkAsWork", () => {
  it("turns an existing 'found in' link into a work link", async () => {
    const [p] = await ctx.db.insert(projects).values({ name: "P", clientName: "C", rate: "1", repos: ["theotech/spfio-core"] }).returning();
    const [t] = await ctx.db.insert(tasks).values({ projectId: p.id, title: "follow-up" }).returning();
    const [pr] = await ctx.db.insert(pullRequests).values({
      host: "bitbucket", repo: "theotech/spfio-core", number: 1544, title: "t", url: "u", state: "merged",
      createdAtHost: NOW, updatedAtHost: NOW,
    }).returning();
    await ctx.db.insert(taskPullRequests).values({ taskId: t.id, pullRequestId: pr.id, kind: "origin", createdAt: new Date("2026-12-01T00:00:00Z") });

    await linkAsWork(ctx.db, pr.id, t.id, NOW);

    const links = await ctx.db.select().from(taskPullRequests);
    expect(links).toHaveLength(1);
    expect(links[0].kind).toBe("work");
    expect(links[0].createdAt.toISOString()).toBe(NOW.toISOString());
  });
});
