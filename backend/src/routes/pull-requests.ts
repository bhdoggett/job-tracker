import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { db } from "../db/client";
import { pullRequests, taskPullRequests, tasks } from "../db/schema/index";
import { parseId } from "../utils/route-helpers";
import { prsForTask } from "../lib/pr-queries";

export const pullRequestsRouter = new Hono();

/** PRs linked to a task. */
pullRequestsRouter.get("/", async (c) => {
  const taskId = Number(c.req.query("taskId"));
  if (!Number.isInteger(taskId) || taskId <= 0) return c.json({ error: "taskId is required" }, 400);
  return c.json(await prsForTask(db, taskId));
});

pullRequestsRouter.post("/:id/link", async (c) => {
  const id = parseId(c);
  const body = await c.req.json().catch(() => null);
  const taskId = Number(body?.taskId);
  if (!Number.isInteger(taskId) || taskId <= 0) return c.json({ error: "taskId is required" }, 400);
  const [pr] = await db.select({ id: pullRequests.id }).from(pullRequests).where(eq(pullRequests.id, id));
  const [task] = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, taskId));
  if (!pr || !task) return c.json({ error: "Not found" }, 404);
  await db.insert(taskPullRequests).values({ taskId, pullRequestId: id }).onConflictDoNothing();
  return c.json({ success: true }, 201);
});

/** Unlinking never re-triggers auto-linking (pr_auto_linked_at is left set). */
pullRequestsRouter.delete("/:id/link/:taskId", async (c) => {
  const id = parseId(c);
  const taskId = Number(c.req.param("taskId"));
  await db
    .delete(taskPullRequests)
    .where(and(eq(taskPullRequests.pullRequestId, id), eq(taskPullRequests.taskId, taskId)));
  return c.json({ success: true });
});

/** Hide a PR that needs no task. */
pullRequestsRouter.post("/:id/dismiss", async (c) => {
  const id = parseId(c);
  const [row] = await db.update(pullRequests).set({ dismissedAt: new Date() }).where(eq(pullRequests.id, id)).returning();
  if (!row) return c.json({ error: "Not found" }, 404);
  return c.json({ success: true });
});
