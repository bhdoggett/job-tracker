import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { normalizeRepo, type HostRepo } from "@job-tracker/shared";
import { HostAuthError, type FetchImpl, type GitHostClient, type HostComment, type HostCommit, type HostPr } from "./types";

const API = "https://api.github.com";

/* eslint-disable @typescript-eslint/no-explicit-any -- host JSON is untyped at the boundary */
type Json = any;

const repoKey = (repo: string) => normalizeRepo(repo) ?? repo.toLowerCase();

/** Maps a GitHub pull to HostPr; null when the user neither authored nor approved it, unless `requireMine` is false. */
export function mapGithubPr(p: Json, reviews: Json[], meLogin: string, repo: string, requireMine = true): HostPr | null {
  const me = meLogin.toLowerCase();
  const authorIsMe = String(p.user?.login ?? "").toLowerCase() === me;
  const approvals = reviews
    .filter((r) => String(r.user?.login ?? "").toLowerCase() === me && r.state === "APPROVED")
    .map((r) => new Date(r.submitted_at))
    .sort((a, b) => b.getTime() - a.getTime());
  if (requireMine && !authorIsMe && approvals.length === 0) return null;
  const state = p.merged_at ? "merged" : p.state === "closed" ? "declined" : "open";
  return {
    host: "github",
    repo: repoKey(repo),
    number: p.number,
    title: p.title,
    url: p.html_url,
    state,
    authorIsMe,
    approvedByMe: approvals.length > 0,
    approvedAt: approvals[0] ?? null,
    sourceBranch: p.head?.ref ?? null,
    createdAt: new Date(p.created_at),
    updatedAt: new Date(p.updated_at),
    closedAt: p.merged_at ? new Date(p.merged_at) : p.closed_at ? new Date(p.closed_at) : null,
  };
}

export function mapGithubCommit(c: Json, repo: string, branch: string | null): HostCommit {
  return {
    host: "github",
    repo: repoKey(repo),
    sha: c.sha,
    message: String(c.commit?.message ?? "").split("\n")[0].trim(),
    url: c.html_url,
    at: new Date(c.commit?.author?.date),
    branch,
  };
}

const COMMENT_PREFIX = { issue: "gh-i", review_comment: "gh-rc", review: "gh-r" } as const;

/** Maps a conversation comment, inline review comment or review; null for a review with no body. */
export function mapGithubComment(c: Json, meLogin: string, kind: keyof typeof COMMENT_PREFIX): HostComment | null {
  const text = String(c.body ?? "");
  if (kind === "review" && !text.trim()) return null;
  return {
    id: `${COMMENT_PREFIX[kind]}:${c.id}`,
    authorIsMe: String(c.user?.login ?? "").toLowerCase() === meLogin.toLowerCase(),
    authorIsBot: c.user?.type === "Bot",
    text,
    createdAt: new Date(c.created_at ?? c.submitted_at),
    isReply: kind === "review_comment" && c.in_reply_to_id != null,
    deleted: false,
    url: c.html_url ?? "",
  };
}

export function mapGithubRepo(r: Json): HostRepo {
  return { host: "github", repo: repoKey(r.full_name), url: r.html_url, private: Boolean(r.private) };
}

const run = promisify(execFile);

/**
 * Where to look for gh. Apps opened from Finder get a PATH without the Homebrew folders,
 * so plain "gh" fails there even when gh is installed and logged in.
 */
const GH_CANDIDATES = ["gh", "/opt/homebrew/bin/gh", "/usr/local/bin/gh"];

/** Reads the GitHub CLI's token. The value is never logged or returned to clients. */
export async function ghAuthToken(): Promise<string> {
  let installed = false;
  for (const gh of GH_CANDIDATES) {
    try {
      const { stdout } = await run(gh, ["auth", "token"], { timeout: 5000 });
      const token = stdout.trim();
      if (token) return token;
      installed = true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") installed = true;
    }
  }
  throw new HostAuthError(installed ? "GitHub CLI not logged in" : "GitHub CLI (gh) not found");
}

interface Options {
  getToken?: () => Promise<string>;
  fetchImpl?: FetchImpl;
}

export function createGithubClient({ getToken = ghAuthToken, fetchImpl = fetch as unknown as FetchImpl }: Options = {}): GitHostClient {
  let token: string | null = null;
  let meCache: { id: string; name: string } | null = null;

  async function get(path: string, retried = false): Promise<Json> {
    token ??= await getToken();
    const res = await fetchImpl(path.startsWith("http") ? path : `${API}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
    });
    if (res.status === 401) {
      token = null;
      if (!retried) return get(path, true);
      throw new HostAuthError("GitHub rejected the gh token (HTTP 401); run `gh auth login`");
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GitHub request failed (HTTP ${res.status})`);
    return res.json();
  }

  async function me() {
    if (!meCache) {
      const u = await get("/user");
      if (!u) throw new HostAuthError("GitHub account not found");
      meCache = { id: u.login, name: u.name ?? u.login };
    }
    return meCache;
  }

  async function commits(path: string, repo: string, branch: string | null, from: Date, to: Date): Promise<HostCommit[]> {
    const rows: Json[] = (await get(path)) ?? [];
    return rows.map((c) => mapGithubCommit(c, repo, branch)).filter((c) => c.at >= from && c.at < to);
  }

  return {
    host: "github",
    me,

    async listRepos() {
      const out: HostRepo[] = [];
      for (let page = 1; page <= 10; page++) {
        const rows: Json[] = (await get(`/user/repos?per_page=100&page=${page}&affiliation=owner,collaborator,organization_member`)) ?? [];
        out.push(...rows.map(mapGithubRepo));
        if (rows.length < 100) break;
      }
      return out;
    },

    async listPullRequests(repo, updatedSince) {
      const { id } = await me();
      const out: HostPr[] = [];
      for (let page = 1; page <= 10; page++) {
        const pulls: Json[] = (await get(`/repos/${repo}/pulls?state=all&sort=updated&direction=desc&per_page=50&page=${page}`)) ?? [];
        let reachedOld = false;
        for (const p of pulls) {
          if (new Date(p.updated_at) < updatedSince) { reachedOld = true; break; }
          const mine = String(p.user?.login ?? "").toLowerCase() === id.toLowerCase();
          const reviews: Json[] = mine ? [] : (await get(`/repos/${repo}/pulls/${p.number}/reviews?per_page=100`)) ?? [];
          const mapped = mapGithubPr(p, reviews, id, repo);
          if (mapped) out.push(mapped);
        }
        if (reachedOld || pulls.length < 50) break;
      }
      return out;
    },

    async getPullRequest(repo, number) {
      const { id } = await me();
      const p = await get(`/repos/${repo}/pulls/${number}`);
      if (!p) return null;
      const reviews: Json[] = (await get(`/repos/${repo}/pulls/${number}/reviews?per_page=100`)) ?? [];
      return mapGithubPr(p, reviews, id, repo, false);
    },

    async listPullRequestComments(repo, number) {
      const { id } = await me();
      const sources = [
        [`/repos/${repo}/issues/${number}/comments`, "issue"],
        [`/repos/${repo}/pulls/${number}/comments`, "review_comment"],
        [`/repos/${repo}/pulls/${number}/reviews`, "review"],
      ] as const;
      const out: HostComment[] = [];
      for (const [path, kind] of sources) {
        for (let page = 1; page <= 10; page++) {
          const rows: Json[] = (await get(`${path}?per_page=100&page=${page}`)) ?? [];
          for (const row of rows) {
            const c = mapGithubComment(row, id, kind);
            if (c) out.push(c);
          }
          if (rows.length < 100) break;
        }
      }
      return out.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    },

    async listMyCommits(repo, from, to, prs) {
      const { id } = await me();
      const range = `author=${encodeURIComponent(id)}&since=${from.toISOString()}&until=${to.toISOString()}&per_page=100`;
      const bySha = new Map<string, HostCommit>();
      for (const c of await commits(`/repos/${repo}/commits?${range}`, repo, null, from, to)) bySha.set(c.sha, c);
      // The PR's own commits: covers unmerged branch work and labels it with the PR's branch.
      for (const pr of prs) {
        const rows: Json[] = (await get(`/repos/${repo}/pulls/${pr.number}/commits?per_page=100`)) ?? [];
        for (const row of rows) {
          if (row.author?.login !== id) continue;
          const c = mapGithubCommit(row, repo, pr.branch);
          if (c.at >= from && c.at < to) bySha.set(c.sha, c);
        }
      }
      return [...bySha.values()];
    },
  };
}
