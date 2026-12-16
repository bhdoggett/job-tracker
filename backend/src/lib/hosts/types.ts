import type { GitHost, HostRepo, PrState } from "@job-tracker/shared";

/** A pull request as read from a host, filtered to ones the user authored or approved. */
export interface HostPr {
  host: GitHost;
  repo: string;
  number: number;
  title: string;
  url: string;
  state: PrState;
  authorIsMe: boolean;
  approvedByMe: boolean;
  approvedAt: Date | null;
  sourceBranch: string | null;
  createdAt: Date;
  updatedAt: Date;
  closedAt: Date | null;
}

export interface HostCommit {
  host: GitHost;
  repo: string;
  sha: string;
  message: string;
  url: string;
  at: Date;
  branch: string | null;
}

/** A comment on a pull request, from any of the host's comment sources. */
export interface HostComment {
  /** Host-unique id, prefixed by source (bb:, gh-i:, gh-rc:, gh-r:). */
  id: string;
  authorIsMe: boolean;
  /** Review bots and app users; never counted as a reviewer. */
  authorIsBot: boolean;
  text: string;
  createdAt: Date;
  isReply: boolean;
  deleted: boolean;
  url: string;
}

export interface GitHostClient {
  host: GitHost;
  /** The signed-in account: Bitbucket uuid / GitHub login, plus a display name. */
  me(): Promise<{ id: string; name: string }>;
  /** Repos the account can read. Bitbucket lists env workspaces plus `extraOwners`; GitHub ignores it. */
  listRepos(extraOwners?: string[]): Promise<HostRepo[]>;
  /** The user's PRs (authored or approved) updated since `updatedSince`. */
  listPullRequests(repo: string, updatedSince: Date): Promise<HostPr[]>;
  getPullRequest(repo: string, number: number): Promise<HostPr | null>;
  /** The user's commits in [from, to), including commits on the given PR branches. */
  /**
   * My commits in [from, to). Commits that belong to one of `prs` (by the PR's own commit list)
   * are labelled with that PR's branch; a branch's history can't be used, as it includes the main branch.
   */
  listMyCommits(repo: string, from: Date, to: Date, prs: { number: number; branch: string }[]): Promise<HostCommit[]>;
  /** Every comment on a PR (conversation, inline and review bodies), oldest first where the host orders them. */
  listPullRequestComments(repo: string, number: number): Promise<HostComment[]>;
}

/** Credentials are missing, expired or lack a scope. */
export class HostAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HostAuthError";
  }
}

export type FetchImpl = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  headers?: { get(name: string): string | null };
}>;
