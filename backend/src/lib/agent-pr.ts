import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { GitHost, PullRequestSummary } from "@job-tracker/shared";
import * as schema from "../db/schema/index";
import { pullRequests, taskPullRequests, tasks } from "../db/schema/index";
import type { HostClients } from "./hosts/index";
import { upsertPullRequest } from "./pr-sync";
import { prsForTask } from "./pr-queries";
import { linkAsWork } from "./pr-links";

type Db = PostgresJsDatabase<typeof schema>;

export interface LinkResult {
  linked: boolean;
  error: string | null;
  pullRequest: PullRequestSummary | null;
}

/**
 * Links an agent's task to a PR: as the PR it was found in ("origin", default) or as the PR's
 * work ("work", which also upgrades an existing origin link). A PR not synced yet is
 * fetched from its host once; any failure is reported, never thrown, so the task is kept.
 */
export async function linkTaskToPr(
  db: Db,
  clients: HostClients,
  taskId: number,
  ref: { host: GitHost; repo: string; number: number },
  now = new Date(),
  kind: "work" | "origin" = "origin"
): Promise<LinkResult> {
  let [row] = await db
    .select({ id: pullRequests.id })
    .from(pullRequests)
    .where(and(eq(pullRequests.host, ref.host), eq(pullRequests.repo, ref.repo), eq(pullRequests.number, ref.number)));

  if (!row) {
    const client = clients[ref.host];
    if (!client) return { linked: false, error: `No ${ref.host} connection to look up the PR`, pullRequest: null };
    try {
      const pr = await client.getPullRequest(ref.repo, ref.number);
      if (!pr) return { linked: false, error: `PR not found on ${ref.host}`, pullRequest: null };
      row = { id: await upsertPullRequest(db, pr, now) };
    } catch (err) {
      return { linked: false, error: (err as Error).message, pullRequest: null };
    }
  }

  if (kind === "work") await linkAsWork(db, row.id, taskId, now);
  else await db.insert(taskPullRequests).values({ taskId, pullRequestId: row.id, kind: "origin" }).onConflictDoNothing();
  await db.update(tasks).set({ prAutoLinkedAt: now }).where(eq(tasks.id, taskId));
  const pullRequest = (await prsForTask(db, taskId)).find((p) => p.id === row.id) ?? null;
  return { linked: true, error: null, pullRequest };
}
