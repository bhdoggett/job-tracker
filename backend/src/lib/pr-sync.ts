import { and, eq, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { GitHost, IntegrationStatus } from "@job-tracker/shared";
import * as schema from "../db/schema/index";
import { projects, pullRequests, taskPullRequests, tasks } from "../db/schema/index";
import { resolveRepoHost } from "./repo-hosts";
import { matchSourceRef } from "./pr-match";
import type { HostClients } from "./hosts/index";
import type { HostPr } from "./hosts/types";

type Db = PostgresJsDatabase<typeof schema>;

const SYNC_WINDOW_DAYS = 60;
const HOSTS: GitHost[] = ["github", "bitbucket"];
const HINTS: Record<GitHost, string> = {
  github: "Run `gh auth login` in a terminal, then Refresh.",
  bitbucket: "Set BITBUCKET_API_KEY in .env (read-only scopes), restart, then Refresh.",
};

export interface SyncResult {
  host: GitHost;
  ok: boolean;
  error: string | null;
  prs: number;
}

const status = new Map<GitHost, IntegrationStatus>();

/** Per-host connection and last-sync state, as of the latest sync. */
export function getIntegrationStatus(): IntegrationStatus[] {
  return HOSTS.map(
    (host) =>
      status.get(host) ?? { host, connected: false, account: null, lastSyncAt: null, lastError: null, hint: HINTS[host] }
  );
}

/** Active projects' linked repos with a known host, grouped by host. */
export async function reposByHost(db: Db): Promise<Map<GitHost, string[]>> {
  const out = new Map<GitHost, string[]>();
  const active = await db.select().from(projects).where(eq(projects.status, "active"));
  for (const p of active) {
    for (const repo of p.repos) {
      const host = await resolveRepoHost(p, repo);
      if (!host) continue;
      const list = out.get(host) ?? [];
      if (!list.includes(repo)) list.push(repo);
      out.set(host, list);
    }
  }
  return out;
}

export async function upsertPullRequest(db: Db, pr: HostPr, now: Date): Promise<number> {
  const values = {
    host: pr.host,
    repo: pr.repo,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    state: pr.state,
    authorIsMe: pr.authorIsMe,
    approvedByMe: pr.approvedByMe,
    approvedAt: pr.approvedAt,
    sourceBranch: pr.sourceBranch,
    createdAtHost: pr.createdAt,
    updatedAtHost: pr.updatedAt,
    closedAt: pr.closedAt,
    syncedAt: now,
  };
  const { host: _h, repo: _r, number: _n, ...changes } = values;
  const [row] = await db
    .insert(pullRequests)
    .values(values)
    .onConflictDoUpdate({
      target: [pullRequests.host, pullRequests.repo, pullRequests.number],
      set: {
        ...changes,
        // Keep the first close time: Bitbucket's stand-in (updated_on) moves on every later comment.
        closedAt: sql`CASE WHEN excluded.closed_at IS NULL THEN NULL ELSE COALESCE(${pullRequests.closedAt}, excluded.closed_at) END`,
      },
    })
    .returning({ id: pullRequests.id });
  return row.id;
}

async function syncHost(db: Db, clients: HostClients, host: GitHost, repos: string[], now: Date): Promise<SyncResult> {
  const client = clients[host];
  const previous = status.get(host);
  if (!client) {
    status.set(host, { host, connected: false, account: null, lastSyncAt: null, lastError: null, hint: HINTS[host] });
    return { host, ok: false, error: "Not configured", prs: 0 };
  }
  try {
    const me = await client.me();
    const since = new Date(now.getTime() - SYNC_WINDOW_DAYS * 86_400_000);
    let count = 0;
    const errors: string[] = [];
    for (const repo of repos) {
      try {
        for (const pr of await client.listPullRequests(repo, since)) {
          await upsertPullRequest(db, pr, now);
          count++;
        }
      } catch (err) {
        // An auth failure affects every repo: stop and report it for the host.
        if ((err as Error).name === "HostAuthError") throw err;
        errors.push(`${repo}: ${(err as Error).message}`);
      }
    }
    const lastError = errors.length > 0 ? errors.join("; ") : null;
    status.set(host, { host, connected: true, account: me.name, lastSyncAt: now.toISOString(), lastError, hint: null });
    return { host, ok: true, error: lastError, prs: count };
  } catch (err) {
    const message = (err as Error).message;
    status.set(host, {
      host, connected: false, account: null, lastSyncAt: previous?.lastSyncAt ?? null, lastError: message, hint: HINTS[host],
    });
    return { host, ok: false, error: message, prs: 0 };
  }
}

let inFlight: Promise<SyncResult[]> | null = null;

/** Upserts the user's PRs (last 60 days) for every active project's linked repos. Concurrent calls share one run. */
export function syncPullRequests(db: Db, clients: HostClients, now = new Date()): Promise<SyncResult[]> {
  inFlight ??= (async () => {
    try {
      const repos = await reposByHost(db);
      const results: SyncResult[] = [];
      for (const host of HOSTS) {
        if (!clients[host]) {
          await syncHost(db, clients, host, [], now);
          continue;
        }
        results.push(await syncHost(db, clients, host, repos.get(host) ?? [], now));
      }
      return results;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/**
 * Links tasks to the PR their source_ref names, once per task. A task whose PR isn't synced
 * yet is retried on the next run; any other task is marked as checked so later runs leave it
 * (and any manual unlink) alone. Returns how many links were made.
 */
export async function autoLinkTasks(db: Db, now = new Date()): Promise<number> {
  const pending = await db.select().from(tasks).where(isNull(tasks.prAutoLinkedAt));
  if (pending.length === 0) return 0;
  const projectRows = await db.select().from(projects);
  const byId = new Map(projectRows.map((p) => [p.id, p]));
  let linked = 0;

  for (const task of pending) {
    const project = task.projectId === null ? undefined : byId.get(task.projectId);
    const repos = (project?.repos ?? [])
      .filter((r) => project?.repoHosts[r])
      .map((r) => ({ host: project!.repoHosts[r], repo: r }));
    const match = matchSourceRef(task.sourceRef, repos);
    if (match) {
      const [pr] = await db
        .select({ id: pullRequests.id })
        .from(pullRequests)
        .where(and(eq(pullRequests.host, match.host), eq(pullRequests.repo, match.repo), eq(pullRequests.number, match.number)));
      if (!pr) continue; // not synced yet: try again next run
      // source_ref names where a follow-up was found, not where it gets done.
      await db.insert(taskPullRequests).values({ taskId: task.id, pullRequestId: pr.id, kind: "origin" }).onConflictDoNothing();
      linked++;
    }
    await db.update(tasks).set({ prAutoLinkedAt: now }).where(eq(tasks.id, task.id));
  }
  return linked;
}

/** Runs `run` now and then every `intervalMs`. Returns a stop function. */
export function startSyncScheduler(run: () => Promise<unknown>, intervalMs = 10 * 60_000): () => void {
  const tick = () => run().catch((err) => console.error("PR sync failed:", err));
  tick();
  const timer = setInterval(tick, intervalMs);
  return () => clearInterval(timer);
}

