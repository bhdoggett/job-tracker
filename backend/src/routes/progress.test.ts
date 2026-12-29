import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { Hono } from "hono";
import { setupTestDb } from "../lib/backup/test-db";
import { monthlyReports, projects } from "../db/schema/index";
import type { GitRunner } from "../lib/progress-report/git-stats";
import { createProgressLogsRouter, createProgressReportsRouter } from "./progress";

type Ctx = Awaited<ReturnType<typeof setupTestDb>>;
let ctx: Ctx;
let app: Hono;
const NOW = new Date(2027, 0, 15);
const git: GitRunner = async () => "";

beforeAll(async () => {
  ctx = await setupTestDb();
  app = new Hono();
  const deps = () => ({ clients: {}, themesClient: null, git, now: NOW });
  app.route("/api/progress-reports", createProgressReportsRouter(ctx.db, deps));
  app.route("/api/progress-logs", createProgressLogsRouter(ctx.db));
});
afterAll(async () => { await ctx.teardown(); });
beforeEach(async () => { await ctx.truncateAll(); });

const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
async function project(progressReport = true) {
  const [p] = await ctx.db.insert(projects).values({ name: "P", clientName: "T", rate: "1", progressReport }).returning();
  return p;
}

describe("progress reports routes", () => {
  it("lists a project's reports by month", async () => {
    const p = await project();
    await ctx.db.insert(monthlyReports).values([
      { projectId: p.id, month: "2026-12-01", source: "seed", metrics: {} as never, summaryMd: "b" },
      { projectId: p.id, month: "2026-11-01", source: "seed", metrics: {} as never, summaryMd: "a" },
    ]);
    const res = await app.request(`/api/progress-reports?projectId=${p.id}`);
    expect(res.status).toBe(200);
    expect((await res.json()).map((r: { month: string }) => r.month)).toEqual(["2026-11-01", "2026-12-01"]);
  });

  it("requires projectId", async () => {
    expect((await app.request("/api/progress-reports")).status).toBe(400);
  });

  it("generates last month by default", async () => {
    const p = await project();
    const res = await app.request("/api/progress-reports/generate", json({ projectId: p.id }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ projectId: p.id, month: "2026-12-01", source: "generated" });
  });

  it("refuses a project that is not opted in", async () => {
    const p = await project(false);
    const res = await app.request("/api/progress-reports/generate", json({ projectId: p.id }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Progress reports are off for this project" });
  });

  it("refuses a month older than 60 days", async () => {
    const p = await project();
    const res = await app.request("/api/progress-reports/generate", json({ projectId: p.id, month: "2026-10-01" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Too far back: PR data only covers the last 60 days" });
  });

  it("always allows last month, even on the 31st", async () => {
    const p = await project();
    const late = new Hono();
    late.route("/r", createProgressReportsRouter(ctx.db, () => ({ clients: {}, themesClient: null, git, now: new Date(2026, 11, 31, 18) })));
    const res = await late.request("/r/generate", json({ projectId: p.id }));
    expect(res.status).toBe(200);
    expect((await res.json()).month).toBe("2026-11-01");
  });

  it("refuses a month that has not started", async () => {
    const p = await project();
    const res = await app.request("/api/progress-reports/generate", json({ projectId: p.id, month: "2027-02-01" }));
    expect(await res.json()).toEqual({ error: "That month has not started" });
  });

  it("rejects a malformed month", async () => {
    const p = await project();
    expect((await app.request("/api/progress-reports/generate", json({ projectId: p.id, month: "Dec" }))).status).toBe(400);
  });
});

describe("progress logs routes", () => {
  it("creates, lists and deletes logs", async () => {
    const p = await project();
    const created = await app.request("/api/progress-logs", json({ projectId: p.id, kind: "read_teammate_pr", loggedOn: "2026-12-10", url: "https://x/pr/1" }));
    expect(created.status).toBe(201);
    const log = await created.json();
    expect(log).toMatchObject({ projectId: p.id, kind: "read_teammate_pr", loggedOn: "2026-12-10", url: "https://x/pr/1", note: null });

    const list = await (await app.request(`/api/progress-logs?projectId=${p.id}`)).json();
    expect(list).toHaveLength(1);

    expect((await app.request(`/api/progress-logs/${log.id}`, { method: "DELETE" })).status).toBe(200);
    expect(await (await app.request(`/api/progress-logs?projectId=${p.id}`)).json()).toEqual([]);
  });

  it("rejects an unknown kind", async () => {
    const p = await project();
    const res = await app.request("/api/progress-logs", json({ projectId: p.id, kind: "vibes", loggedOn: "2026-12-10" }));
    expect(res.status).toBe(400);
  });
});
