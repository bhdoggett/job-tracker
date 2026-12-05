import { eq } from "drizzle-orm";
import type { GitHost } from "@job-tracker/shared";
import { projects } from "../db/schema/index";
import { normalizeRepo } from "./agent-tasks";
import { resolveFolderRepo } from "./repo-folder";
import type { db as appDb } from "../db/client";

const HOSTS = new Set<GitHost>(["github", "bitbucket"]);

/** Stored host for a linked repo, else the host of its linked folder's origin remote, else null (unknown). */
export async function resolveRepoHost(
  project: { repoHosts: Record<string, GitHost>; repoPaths: Record<string, string> },
  repo: string,
  folderHost: (path: string) => Promise<GitHost | null> = defaultFolderHost
): Promise<GitHost | null> {
  const stored = project.repoHosts[repo];
  if (stored) return stored;
  const path = project.repoPaths[repo];
  return path ? folderHost(path) : null;
}

async function defaultFolderHost(path: string): Promise<GitHost | null> {
  const r = await resolveFolderRepo(path);
  return r.ok ? r.host : null;
}

/** Keeps entries whose normalized key is a linked repo and whose value is a supported host. */
export function cleanRepoHosts(input: unknown, repos: string[]): Record<string, GitHost> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return {};
  const linked = new Set(repos);
  const out: Record<string, GitHost> = {};
  for (const [key, value] of Object.entries(input)) {
    const repo = normalizeRepo(key);
    if (repo && linked.has(repo) && HOSTS.has(value as GitHost)) out[repo] = value as GitHost;
  }
  return out;
}

type Db = typeof appDb;

/** Fills repo_hosts from linked folders for repos with no stored host. Returns how many were filled. */
export async function backfillRepoHosts(db: Db): Promise<number> {
  let filled = 0;
  for (const p of await db.select().from(projects)) {
    const hosts = { ...p.repoHosts };
    for (const repo of p.repos) {
      if (hosts[repo] || !p.repoPaths[repo]) continue;
      const host = await defaultFolderHost(p.repoPaths[repo]);
      if (host) { hosts[repo] = host; filled++; }
    }
    if (Object.keys(hosts).length !== Object.keys(p.repoHosts).length) {
      await db.update(projects).set({ repoHosts: hosts }).where(eq(projects.id, p.id));
    }
  }
  return filled;
}
