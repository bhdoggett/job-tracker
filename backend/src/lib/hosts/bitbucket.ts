import { normalizeRepo, type HostRepo, type PrState } from "@job-tracker/shared";
import { HostAuthError, type FetchImpl, type GitHostClient, type HostComment, type HostCommit, type HostPr } from "./types";

const API = "https://api.bitbucket.org/2.0";
const MAX_COMMIT_PAGES = 10;
const MAX_TRIES = 3;
const DEFAULT_RETRY_MS = 2000;

/* eslint-disable @typescript-eslint/no-explicit-any -- host JSON is untyped at the boundary */
type Json = any;

const STATES: Record<string, PrState> = { OPEN: "open", MERGED: "merged", DECLINED: "declined", SUPERSEDED: "declined" };

/**
 * Maps a Bitbucket PR to HostPr. Returns null when the user neither authored nor
 * approved it (comment-only participation does not count), unless `requireMine` is false.
 */
export function mapBitbucketPr(pr: Json, repo: string, meUuid: string, requireMine = true): HostPr | null {
  const authorIsMe = pr.author?.uuid === meUuid;
  const approval = (pr.participants ?? []).find((p: Json) => p.user?.uuid === meUuid && p.approved);
  if (requireMine && !authorIsMe && !approval) return null;
  const state = STATES[pr.state] ?? "open";
  return {
    host: "bitbucket",
    repo: normalizeRepo(repo) ?? repo.toLowerCase(),
    number: pr.id,
    title: pr.title,
    url: pr.links?.html?.href ?? "",
    state,
    authorIsMe,
    approvedByMe: Boolean(approval),
    approvedAt: approval?.participated_on ? new Date(approval.participated_on) : null,
    sourceBranch: pr.source?.branch?.name ?? null,
    createdAt: new Date(pr.created_on),
    updatedAt: new Date(pr.updated_on),
    // Bitbucket has no merged-at field; updated_on is when the PR was closed.
    closedAt: state === "open" ? null : new Date(pr.updated_on),
  };
}

/** Maps a commit by the user; null for others or when Bitbucket couldn't match the author to an account. */
export function mapBitbucketCommit(c: Json, repo: string, meUuid: string): HostCommit | null {
  if (c.author?.user?.uuid !== meUuid) return null;
  return {
    host: "bitbucket",
    repo: normalizeRepo(repo) ?? repo.toLowerCase(),
    sha: c.hash,
    message: String(c.message ?? "").split("\n")[0].trim(),
    url: c.links?.html?.href ?? "",
    at: new Date(c.date),
    branch: null,
  };
}

export function mapBitbucketComment(c: Json, meUuid: string): HostComment {
  return {
    id: `bb:${c.id}`,
    authorIsMe: c.user?.uuid === meUuid,
    authorIsBot: c.user?.type === "app_user",
    text: String(c.content?.raw ?? ""),
    createdAt: new Date(c.created_on),
    isReply: Boolean(c.parent),
    deleted: Boolean(c.deleted),
    url: c.links?.html?.href ?? "",
  };
}

export function mapBitbucketRepo(r: Json): HostRepo {
  return {
    host: "bitbucket",
    repo: normalizeRepo(r.full_name) ?? String(r.full_name).toLowerCase(),
    url: r.links?.html?.href ?? "",
    private: Boolean(r.is_private),
  };
}

interface Options {
  token: string;
  workspaces: string[];
  fetchImpl?: FetchImpl;
  /** Injectable for tests; waits before retrying a 429. */
  sleep?: (ms: number) => Promise<void>;
}

/** A long Retry-After would stall PR sync and the request that asked; wait at most this long. */
const MAX_RETRY_MS = 30_000;
const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createBitbucketClient({ token, workspaces, fetchImpl = fetch as unknown as FetchImpl, sleep = defaultSleep }: Options): GitHostClient {
  let meCache: { id: string; name: string } | null = null;

  async function get(url: string): Promise<Json> {
    let res = await send(url);
    for (let tries = 1; res.status === 429 && tries < MAX_TRIES; tries++) {
      const seconds = Number(res.headers?.get("retry-after"));
      await sleep(Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_MS) : DEFAULT_RETRY_MS);
      res = await send(url);
    }
    if (res.status === 429) throw new Error("Bitbucket rate limit (HTTP 429)");
    // 401 is a bad key. 403 on the account means missing scopes; on a repo it only means
    // this key can't read that repo, which must not take the whole host offline.
    if (res.status === 401 || (res.status === 403 && url === "/user")) {
      throw new HostAuthError(`Bitbucket rejected the API key (HTTP ${res.status}); check BITBUCKET_API_KEY and its scopes`);
    }
    if (res.status === 403) throw new Error(`Bitbucket denied access to this repo (HTTP 403)`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Bitbucket request failed (HTTP ${res.status})`);
    return res.json();
  }

  function send(url: string) {
    return fetchImpl(url.startsWith("http") ? url : `${API}${url}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
  }

  async function me() {
    if (!meCache) {
      const u = await get("/user");
      if (!u) throw new HostAuthError("Bitbucket account not found");
      meCache = { id: u.uuid, name: u.display_name ?? u.nickname ?? "Bitbucket user" };
    }
    return meCache;
  }

  async function* pages(first: string, maxPages = Infinity): AsyncGenerator<Json[]> {
    let url: string | null = first;
    for (let i = 0; url && i < maxPages; i++) {
      const page: Json = await get(url);
      if (!page) return;
      yield page.values ?? [];
      url = page.next ?? null;
    }
  }

  return {
    host: "bitbucket",
    me,

    async listRepos(extraOwners = []) {
      const owners = [...new Set([...workspaces, ...extraOwners].map((w) => w.trim().toLowerCase()).filter(Boolean))];
      const out: HostRepo[] = [];
      for (const ws of owners) {
        for await (const values of pages(`/repositories/${encodeURIComponent(ws)}?pagelen=100`)) {
          out.push(...values.map(mapBitbucketRepo));
        }
      }
      return out;
    },

    async listPullRequests(repo, updatedSince) {
      const { id } = await me();
      const q = encodeURIComponent(`updated_on>${updatedSince.toISOString()}`);
      const first = `/repositories/${repo}/pullrequests?state=OPEN&state=MERGED&state=DECLINED&state=SUPERSEDED&pagelen=50&q=${q}&fields=%2Bvalues.participants`;
      const out: HostPr[] = [];
      for await (const values of pages(first)) {
        for (const pr of values) {
          const mapped = mapBitbucketPr(pr, repo, id);
          if (mapped) out.push(mapped);
        }
      }
      return out;
    },

    async getPullRequest(repo, number) {
      const { id } = await me();
      const pr = await get(`/repositories/${repo}/pullrequests/${number}`);
      return pr ? mapBitbucketPr(pr, repo, id, false) : null;
    },

    async listPullRequestComments(repo, number) {
      const { id } = await me();
      const out: HostComment[] = [];
      for await (const values of pages(`/repositories/${repo}/pullrequests/${number}/comments?pagelen=100`)) {
        out.push(...values.map((c: Json) => mapBitbucketComment(c, id)));
      }
      return out;
    },

    async listMyCommits(repo, from, to, prs) {
      // /commits covers all branches, newest first, with no date filter: page until older than `from`.
      const { id } = await me();
      const out: HostCommit[] = [];
      for await (const values of pages(`/repositories/${repo}/commits?pagelen=100`, MAX_COMMIT_PAGES)) {
        for (const c of values) {
          const at = new Date(c.date);
          if (at >= from && at < to) {
            const mapped = mapBitbucketCommit(c, repo, id);
            if (mapped) out.push(mapped);
          }
        }
        const last = values[values.length - 1];
        if (!last || new Date(last.date) < from) break;
      }
      // Label commits with the branch of the PR that contains them (one page of each PR's commits).
      for (const pr of out.length > 0 ? prs : []) {
        const page = await get(`/repositories/${repo}/pullrequests/${pr.number}/commits?pagelen=100`);
        const inPr = new Set<string>((page?.values ?? []).map((c: Json) => c.hash));
        for (const c of out) if (!c.branch && inPr.has(c.sha)) c.branch = pr.branch;
      }
      return out;
    },
  };
}
