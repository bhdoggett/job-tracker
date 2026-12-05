import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../db/schema/index";
import { taskPullRequests } from "../db/schema/index";

type Db = PostgresJsDatabase<typeof schema>;

/**
 * Links a task to a PR as the PR's work. An existing "found in" link for the same pair becomes
 * a work link, and its time is refreshed so a merged prompt dismissed earlier can come back.
 */
export async function linkAsWork(db: Db, pullRequestId: number, taskId: number, now = new Date()): Promise<void> {
  await db
    .insert(taskPullRequests)
    .values({ taskId, pullRequestId, kind: "work", createdAt: now })
    .onConflictDoUpdate({
      target: [taskPullRequests.taskId, taskPullRequests.pullRequestId],
      set: { kind: "work", createdAt: now },
    });
}
