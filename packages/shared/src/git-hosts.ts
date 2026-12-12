import { normalizeRepo } from "./repo";

export type GitHost = "github" | "bitbucket";
export type PrState = "open" | "merged" | "declined";

const HOSTS: Record<string, GitHost> = { "github.com": "github", "bitbucket.org": "bitbucket" };

/** Which supported host a git remote (https, ssh:// or scp-style) points at; null for others. */
export function hostFromRemote(remote: string): GitHost | null {
  const m = remote.trim().match(/^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?([^/:]+)[/:]/i);
  return m ? HOSTS[m[1].toLowerCase()] ?? null : null;
}

/** Host, owner/name and number of a GitHub or Bitbucket pull request web URL. */
export function parsePrUrl(url: string): { host: GitHost; repo: string; number: number } | null {
  const m = url.trim().match(/^https?:\/\/(?:www\.)?(github\.com|bitbucket\.org)\/([^/]+)\/([^/]+)\/(pull|pull-requests)\/(\d+)(?:[/?#].*)?$/i);
  if (!m) return null;
  const host = HOSTS[m[1].toLowerCase()];
  if ((host === "github") !== (m[4].toLowerCase() === "pull")) return null;
  const repo = normalizeRepo(`${m[2]}/${m[3]}`);
  return repo ? { host, repo, number: Number(m[5]) } : null;
}

export interface PullRequestSummary {
  id: number;
  host: GitHost;
  repo: string;
  number: number;
  title: string;
  url: string;
  state: PrState;
  authorIsMe: boolean;
  approvedByMe: boolean;
  sourceBranch: string | null;
  closedAt: string | null;
  updatedAt: string;
  projectId: number | null;
  projectName: string | null;
}

export interface HostRepo {
  host: GitHost;
  repo: string;
  url: string;
  private: boolean;
}

export interface IntegrationStatus {
  host: GitHost;
  connected: boolean;
  account: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  hint: string | null;
}

export interface ActivityItem {
  kind: "commit" | "pr_opened" | "pr_merged" | "approved";
  host: GitHost;
  repo: string;
  title: string;
  url: string;
  at: string;
  branch: string | null;
  pullRequestId: number | null;
  taskIds: number[];
  /** The active project that links this repo, if any. */
  projectId: number | null;
  projectName: string | null;
}
