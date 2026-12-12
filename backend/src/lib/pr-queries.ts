import { asc, eq, getTableColumns, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { PrState, PullRequestSummary } from "@job-tracker/shared";
import * as schema from "../db/schema/index";
import { projects, pullRequests, taskPullRequests, tasks } from "../db/schema/index";
import { selectMergedOpenTasks, selectUnlinkedPrs } from "./pr-today";

type Db = PostgresJsDatabase<typeof schema>;
type PrRow = typeof pullRequests.$inferSelect;
export type ProjectRef = { id: number; name: string };

/** repo -> the active project that links it (lowest id wins). */
export async function activeRepoIndex(db: Db): Promise<Map<string, ProjectRef>> {
  const index = new Map<string, ProjectRef>();
  const rows = await db.select().from(projects).where(eq(projects.status, "active")).orderBy(asc(projects.id));
  for (const p of rows) for (const repo of p.repos) if (!index.has(repo)) index.set(repo, { id: p.id, name: p.name });
  return index;
}

export function toSummary(row: PrRow, project: ProjectRef | undefined): PullRequestSummary {
  return {
    id: row.id,
    host: row.host,
    repo: row.repo,
    number: row.number,
    title: row.title,
    url: row.url,
    state: row.state,
    authorIsMe: row.authorIsMe,
    approvedByMe: row.approvedByMe,
    sourceBranch: row.sourceBranch,
    closedAt: row.closedAt?.toISOString() ?? null,
    updatedAt: row.updatedAtHost.toISOString(),
    projectId: project?.id ?? null,
    projectName: project?.name ?? null,
  };
}

/** Unlinked PRs and "merged, mark done?" tasks for the Today screen. */
export async function todayPrData(db: Db, now: Date) {
  const index = await activeRepoIndex(db);
  const prs = await db.select().from(pullRequests);
  // Only "work" links cover a PR or drive the merged prompt; "origin" links are informational.
  const links = (await db.select().from(taskPullRequests)).filter((l) => l.kind === "work");
  const linkedPrIds = new Set(links.map((l) => l.pullRequestId));

  const candidates = prs
    .filter((p) => index.has(p.repo))
    .map((p) => ({ ...p, linked: linkedPrIds.has(p.id) }));
  const unlinkedPrs = selectUnlinkedPrs(candidates, now)
    .sort((a, b) => b.updatedAtHost.getTime() - a.updatedAtHost.getTime())
    .map((p) => toSummary(p, index.get(p.repo)));

  const prById = new Map(prs.map((p) => [p.id, p]));
  const linkedTaskIds = [...new Set(links.map((l) => l.taskId))];
  const taskRows = linkedTaskIds.length
    ? await db
        .select({ ...getTableColumns(tasks), projectName: projects.name })
        .from(tasks)
        .leftJoin(projects, eq(tasks.projectId, projects.id))
        .where(inArray(tasks.id, linkedTaskIds))
    : [];
  const withPrs = taskRows.map((t) => {
      const mine = links.filter((l) => l.taskId === t.id);
      return {
        ...t,
        prs: mine.map((l) => ({ state: prById.get(l.pullRequestId)!.state as PrState, linkedAt: l.createdAt })),
        pullRequests: mine.map((l) => {
          const pr = prById.get(l.pullRequestId)!;
          return toSummary(pr, index.get(pr.repo));
        }),
      };
    });
  const mergedOpenTasks = selectMergedOpenTasks(withPrs).map(({ prs: _prs, ...t }) => t);

  return { unlinkedPrs, mergedOpenTasks };
}

/** The Today screen's "PRs without a task", limited to one project. */
export async function unlinkedPrsForProject(db: Db, projectId: number, now: Date): Promise<PullRequestSummary[]> {
  const { unlinkedPrs } = await todayPrData(db, now);
  return unlinkedPrs.filter((p) => p.projectId === projectId);
}

export async function prsForTask(db: Db, taskId: number): Promise<(PullRequestSummary & { linkKind: "work" | "origin" })[]> {
  const index = await activeRepoIndex(db);
  const rows = await db
    .select({ ...getTableColumns(pullRequests), linkKind: taskPullRequests.kind })
    .from(pullRequests)
    .innerJoin(taskPullRequests, eq(taskPullRequests.pullRequestId, pullRequests.id))
    .where(eq(taskPullRequests.taskId, taskId))
    .orderBy(asc(pullRequests.repo), asc(pullRequests.number));
  return rows.map(({ linkKind, ...r }) => ({ ...toSummary(r, index.get(r.repo)), linkKind }));
}

/** taskId -> states of its linked PRs, for the tasks table. */
export async function prStatesByTask(db: Db): Promise<Map<number, PrState[]>> {
  const rows = await db
    .select({ taskId: taskPullRequests.taskId, state: pullRequests.state })
    .from(taskPullRequests)
    .innerJoin(pullRequests, eq(taskPullRequests.pullRequestId, pullRequests.id))
    .where(eq(taskPullRequests.kind, "work"));
  const out = new Map<number, PrState[]>();
  for (const r of rows) out.set(r.taskId, [...(out.get(r.taskId) ?? []), r.state]);
  return out;
}
