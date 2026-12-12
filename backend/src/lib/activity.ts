import { inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { ActivityItem, GitHost } from "@job-tracker/shared";
import * as schema from "../db/schema/index";
import { pullRequests, taskPullRequests } from "../db/schema/index";
import type { HostClients } from "./hosts/index";
import type { HostCommit, HostPr } from "./hosts/types";
import { reposByHost } from "./pr-sync";
import { activeRepoIndex, type ProjectRef } from "./pr-queries";

type Db = PostgresJsDatabase<typeof schema>;
type ActivityPr = HostPr & { id: number; taskIds: number[] };

const CACHE_MS = 10 * 60_000;
const PR_WINDOW_DAYS = 60;
const PER_HOST_CONCURRENCY = 4;

/** Local midnight of `date` (YYYY-MM-DD) to the next local midnight. */
export function localDayBounds(date: string): { from: Date; to: Date } {
  const [y, m, d] = date.split("-").map(Number);
  return { from: new Date(y, m - 1, d), to: new Date(y, m - 1, d + 1) };
}

/** Turns a day's commits and the synced PRs into activity items, oldest first. */
export function buildActivity(input: {
  commits: HostCommit[];
  prs: ActivityPr[];
  date: string;
  /** repo -> the project that links it; items for other repos get no project. */
  projects?: Map<string, ProjectRef>;
}): ActivityItem[] {
  const { from, to } = localDayBounds(input.date);
  const inDay = (d: Date | null) => d !== null && d >= from && d < to;
  const items: (ActivityItem & { atMs: number })[] = [];
  const push = (item: Omit<ActivityItem, "at" | "projectId" | "projectName">, at: Date) => {
    const project = input.projects?.get(item.repo);
    items.push({
      ...item,
      projectId: project?.id ?? null,
      projectName: project?.name ?? null,
      at: at.toISOString(),
      atMs: at.getTime(),
    });
  };

  for (const c of input.commits) {
    if (!inDay(c.at)) continue;
    const pr = c.branch
      ? input.prs.find((p) => p.host === c.host && p.repo === c.repo && p.sourceBranch === c.branch)
      : undefined;
    push(
      {
        kind: "commit", host: c.host, repo: c.repo, title: c.message.split("\n")[0], url: c.url, branch: c.branch,
        pullRequestId: pr?.id ?? null, taskIds: pr?.taskIds ?? [],
      },
      c.at
    );
  }

  for (const p of input.prs) {
    const base = {
      host: p.host, repo: p.repo, title: `#${p.number} ${p.title}`, url: p.url, branch: p.sourceBranch,
      pullRequestId: p.id, taskIds: p.taskIds,
    };
    if (p.authorIsMe && inDay(p.createdAt)) push({ kind: "pr_opened", ...base }, p.createdAt);
    if (p.authorIsMe && p.state === "merged" && inDay(p.closedAt)) push({ kind: "pr_merged", ...base }, p.closedAt!);
    if (p.approvedByMe && inDay(p.approvedAt)) push({ kind: "approved", ...base }, p.approvedAt!);
  }

  return items.sort((a, b) => a.atMs - b.atMs).map(({ atMs: _atMs, ...item }) => item);
}

/** Runs `fns` with at most `limit` in flight. */
async function pool<T>(fns: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const out: T[] = new Array(fns.length);
  let next = 0;
  const worker = async () => {
    while (next < fns.length) {
      const i = next++;
      out[i] = await fns[i]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, fns.length) }, worker));
  return out;
}

const commitCache = new Map<string, { at: number; commits: HostCommit[] }>();

/**
 * The user's activity for a local day across active projects' linked repos: commits fetched live
 * (cached 10 minutes per repo and day) plus PR events from the synced table. A failing host is
 * listed in `unavailable`; the other host's items are still returned.
 */
export async function loadActivity(db: Db, clients: HostClients, date: string, now = new Date()) {
  const { from, to } = localDayBounds(date);
  const repos = await reposByHost(db);
  const allRepos = [...repos.values()].flat();

  const prRows = allRepos.length ? await db.select().from(pullRequests).where(inArray(pullRequests.repo, allRepos)) : [];
  const links = prRows.length
    ? await db
        .select()
        .from(taskPullRequests)
        .where(inArray(taskPullRequests.pullRequestId, prRows.map((p) => p.id)))
    : [];
  // Only "work" links say which task a PR's work belongs to.
  const workLinks = links.filter((l) => l.kind === "work");
  const prs: ActivityPr[] = prRows.map((p) => ({
    id: p.id, host: p.host, repo: p.repo, number: p.number, title: p.title, url: p.url, state: p.state,
    authorIsMe: p.authorIsMe, approvedByMe: p.approvedByMe, approvedAt: p.approvedAt, sourceBranch: p.sourceBranch,
    createdAt: p.createdAtHost, updatedAt: p.updatedAtHost, closedAt: p.closedAt,
    taskIds: workLinks.filter((l) => l.pullRequestId === p.id).map((l) => l.taskId),
  }));

  // My PRs that were open at some point that day; older days only have default-branch commits.
  const withinWindow = now.getTime() - from.getTime() <= PR_WINDOW_DAYS * 86_400_000;
  const prsFor = (host: GitHost, repo: string) =>
    withinWindow
      ? prs
          .filter((p) => p.host === host && p.repo === repo && p.authorIsMe && p.sourceBranch)
          .filter((p) => p.createdAt < to && (p.closedAt === null || p.closedAt >= from))
          .map((p) => ({ number: p.number, branch: p.sourceBranch! }))
      : [];

  const unavailable: GitHost[] = [];
  const commits: HostCommit[] = [];
  await Promise.all(
    [...repos.entries()].map(async ([host, hostRepos]) => {
      const client = clients[host];
      if (!client) {
        unavailable.push(host);
        return;
      }
      try {
        const lists = await pool(
          hostRepos.map((repo) => async () => {
            const key = `${host}:${repo}:${date}`;
            const hit = commitCache.get(key);
            if (hit && now.getTime() - hit.at < CACHE_MS) return hit.commits;
            const fetched = await client.listMyCommits(repo, from, to, prsFor(host, repo));
            commitCache.set(key, { at: now.getTime(), commits: fetched });
            return fetched;
          }),
          PER_HOST_CONCURRENCY
        );
        commits.push(...lists.flat());
      } catch (err) {
        console.error(`Activity from ${host} failed:`, (err as Error).message);
        unavailable.push(host);
      }
    })
  );

  const projectIndex = await activeRepoIndex(db);
  return { date, items: buildActivity({ commits, prs, date, projects: projectIndex }), unavailable };
}

