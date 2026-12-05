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
  listMyCommits(repo: string, from: Date, to: Date, prBranches: string[]): Promise<HostCommit[]>;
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
}>;
