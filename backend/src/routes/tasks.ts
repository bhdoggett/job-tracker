import { Hono } from "hono";
import { db } from "../db/client";
import { tasks } from "../db/schema/index";
import { eq, and, isNull } from "drizzle-orm";
import { parseId, rowOrNotFound } from "../utils/route-helpers";
import { prStatesByTask } from "../lib/pr-queries";
import { taskIdsWithTime } from "../lib/task-time";

export const tasksRouter = new Hono();

tasksRouter.get("/", async (c) => {
  const projectId = c.req.query("projectId");
  const status = c.req.query("status") as
    | "todo"
    | "in_progress"
    | "done"
    | undefined;

  const business = c.req.query("business");

  const conditions = [];
  if (business === "true") conditions.push(isNull(tasks.projectId));
  else if (projectId) conditions.push(eq(tasks.projectId, parseInt(projectId, 10)));
  if (status) conditions.push(eq(tasks.status, status));

  const rows = await db.query.tasks.findMany({
    where: conditions.length > 0 ? and(...conditions) : undefined,
    orderBy: (t, { asc }) => [asc(t.createdAt)],
  });
  const [prStates, withTime] = await Promise.all([prStatesByTask(db), taskIdsWithTime(db)]);
  return c.json(rows.map((t) => ({ ...t, prStates: prStates.get(t.id) ?? [], hasTime: withTime.has(t.id) })));
});

tasksRouter.post("/", async (c) => {
  const body = await c.req.json();
  const [row] = await db
    .insert(tasks)
    .values({
      projectId: body.projectId ?? null,
      title: body.title,
      description: body.description ?? null,
      status: body.status ?? "todo",
      dueDate: body.dueDate ?? null,
    })
    .returning();
  return c.json(row, 201);
});

tasksRouter.get("/:id", async (c) => {
  const id = parseId(c);
  const row = await db.query.tasks.findFirst({ where: eq(tasks.id, id) });
  return rowOrNotFound(c, row);
});

tasksRouter.patch("/:id", async (c) => {
  const id = parseId(c);
  const body = await c.req.json();
  const [row] = await db
    .update(tasks)
    .set({ ...body, updatedAt: new Date() })
    .where(eq(tasks.id, id))
    .returning();
  return rowOrNotFound(c, row);
});

/** "Keep open" on the merged-PR prompt. */
tasksRouter.post("/:id/keep-open", async (c) => {
  const id = parseId(c);
  const [row] = await db
    .update(tasks)
    .set({ mergePromptDismissedAt: new Date() })
    .where(eq(tasks.id, id))
    .returning();
  return rowOrNotFound(c, row);
});

tasksRouter.delete("/:id", async (c) => {
  const id = parseId(c);
  const [row] = await db.delete(tasks).where(eq(tasks.id, id)).returning();
  if (!row) return c.json({ error: "Not found" }, 404);
  return c.json({ success: true });
});
