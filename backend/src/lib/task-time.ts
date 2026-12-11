import { eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../db/schema/index";
import { tasks, timeEntries, timeEntryTasks } from "../db/schema/index";

type Db = PostgresJsDatabase<typeof schema>;

/** Ids of tasks that are in at least one time entry, so done tasks with no time can be flagged. */
export async function taskIdsWithTime(db: Db): Promise<Set<number>> {
  const rows = await db.selectDistinct({ taskId: timeEntryTasks.taskId }).from(timeEntryTasks);
  return new Set(rows.map((r) => r.taskId));
}

export type AddTaskResult = "added" | "entry-not-found" | "task-not-found" | "other-project";

/**
 * Adds a task to an existing time entry without touching the entry's hours or other tasks.
 * The task must belong to the entry's project. Adding a task that is already there is a no-op.
 */
export async function addTaskToEntry(db: Db, timeEntryId: number, taskId: number): Promise<AddTaskResult> {
  const entry = await db.query.timeEntries.findFirst({ where: eq(timeEntries.id, timeEntryId) });
  if (!entry) return "entry-not-found";
  const task = await db.query.tasks.findFirst({ where: eq(tasks.id, taskId) });
  if (!task) return "task-not-found";
  if (task.projectId !== entry.projectId) return "other-project";
  await db.insert(timeEntryTasks).values({ timeEntryId, taskId }).onConflictDoNothing();
  return "added";
}
