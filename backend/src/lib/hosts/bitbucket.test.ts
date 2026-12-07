import { describe, it, expect } from "vitest";
import { createBitbucketClient, mapBitbucketCommit, mapBitbucketPr, mapBitbucketRepo } from "./bitbucket";
import { HostAuthError, type FetchImpl } from "./types";

const ME = "{me-uuid}";
const OTHER = "{other-uuid}";
const TOKEN = "ATATT-secret-token";

const pr = (over: Record<string, unknown> = {}) => ({
  id: 1544,
  title: "refactor: share saveDoc",
  state: "OPEN",
  author: { uuid: OTHER },
  participants: [],
  source: { branch: { name: "refactor/shared-save-doc" } },
  links: { html: { href: "https://bitbucket.org/theotech/spfio-core/pull-requests/1544" } },
  created_on: "2026-12-01T10:00:00.000000+00:00",
  updated_on: "2026-12-02T10:00:00.000000+00:00",
  ...over,
});

describe("mapBitbucketPr", () => {
  it("marks PRs I authored", () => {
    const m = mapBitbucketPr(pr({ author: { uuid: ME } }), "TheoTech/spfio-core", ME);
    expect(m).toMatchObject({
      host: "bitbucket", repo: "theotech/spfio-core", number: 1544, state: "open", authorIsMe: true,
      approvedByMe: false, closedAt: null, sourceBranch: "refactor/shared-save-doc",
      url: "https://bitbucket.org/theotech/spfio-core/pull-requests/1544",
    });
  });

  it("marks PRs I approved, with when", () => {
    const m = mapBitbucketPr(
      pr({ participants: [{ user: { uuid: ME }, approved: true, participated_on: "2026-12-02T09:00:00+00:00" }] }),
      "theotech/spfio-core",
      ME
    );
    expect(m?.approvedByMe).toBe(true);
    expect(m?.approvedAt?.toISOString()).toBe("2026-12-02T09:00:00.000Z");
  });

  it("ignores comment-only participation", () => {
    expect(mapBitbucketPr(pr({ participants: [{ user: { uuid: ME }, approved: false }] }), "theotech/spfio-core", ME)).toBeNull();
  });

  it("maps merged and declined states with a close time", () => {
    const merged = mapBitbucketPr(pr({ state: "MERGED", author: { uuid: ME } }), "theotech/spfio-core", ME);
    expect(merged?.state).toBe("merged");
    expect(merged?.closedAt?.toISOString()).toBe("2026-12-02T10:00:00.000Z");
    expect(mapBitbucketPr(pr({ state: "DECLINED", author: { uuid: ME } }), "theotech/spfio-core", ME)?.state).toBe("declined");
    expect(mapBitbucketPr(pr({ state: "SUPERSEDED", author: { uuid: ME } }), "theotech/spfio-core", ME)?.state).toBe("declined");
  });
});

describe("mapBitbucketCommit", () => {
  const commit = (author: unknown) => ({
    hash: "a1b2", message: "Fix caption drift\n\nlonger body", date: "2026-12-03T15:00:00+00:00",
    author, links: { html: { href: "https://bitbucket.org/theotech/spfio-core/commits/a1b2" } },
  });
  it("keeps my commits with the first message line", () => {
    expect(mapBitbucketCommit(commit({ user: { uuid: ME } }), "theotech/spfio-core", ME)).toMatchObject({
      sha: "a1b2", message: "Fix caption drift", url: "https://bitbucket.org/theotech/spfio-core/commits/a1b2",
    });
  });
  it("drops commits by others or with no mapped user", () => {
    expect(mapBitbucketCommit(commit({ user: { uuid: OTHER } }), "theotech/r", ME)).toBeNull();
    expect(mapBitbucketCommit(commit({ raw: "Ben <b@x>" }), "theotech/r", ME)).toBeNull();
  });
});

it("mapBitbucketRepo", () => {
  expect(mapBitbucketRepo({ full_name: "TheoTech/Spfio-Core", is_private: true, links: { html: { href: "u" } } })).toEqual({
    host: "bitbucket", repo: "theotech/spfio-core", url: "u", private: true,
  });
});

function fakeFetch(routes: Record<string, unknown | number>) {
  const calls: { url: string; auth?: string }[] = [];
  const fetchImpl: FetchImpl = async (url, init) => {
    calls.push({ url, auth: init?.headers?.Authorization });
    const key = Object.keys(routes).find((k) => url.includes(k));
    const body = key === undefined ? 404 : routes[key];
    if (typeof body === "number") return { ok: false, status: body, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  };
  return { fetchImpl, calls };
}

describe("createBitbucketClient", () => {
  it("sends the bearer token and reads me()", async () => {
    const { fetchImpl, calls } = fakeFetch({ "/2.0/user": { uuid: ME, display_name: "Ben" } });
    const client = createBitbucketClient({ token: TOKEN, workspaces: [], fetchImpl });
    expect(await client.me()).toEqual({ id: ME, name: "Ben" });
    expect(calls[0].auth).toBe(`Bearer ${TOKEN}`);
  });

  it("pages PRs and keeps only mine", async () => {
    const { fetchImpl, calls } = fakeFetch({
      "/2.0/user": { uuid: ME, display_name: "Ben" },
      "page=2": { values: [pr({ id: 2, author: { uuid: ME } })] },
      "/pullrequests?": {
        values: [pr({ id: 1, author: { uuid: ME } }), pr({ id: 3 })],
        next: "https://api.bitbucket.org/2.0/repositories/theotech/spfio-core/pullrequests?page=2",
      },
    });
    const client = createBitbucketClient({ token: TOKEN, workspaces: [], fetchImpl });
    const prs = await client.listPullRequests("theotech/spfio-core", new Date("2026-10-01T00:00:00Z"));
    expect(prs.map((p) => p.number)).toEqual([1, 2]);
    expect(decodeURIComponent(calls.find((c) => c.url.includes("/pullrequests?"))!.url)).toContain('updated_on>2026-10-01T00:00:00.000Z');
  });

  it("stops paging commits once they are older than the day, capped at 10 pages", async () => {
    let pages = 0;
    const fetchImpl: FetchImpl = async (url) => {
      if (url.includes("/2.0/user")) return { ok: true, status: 200, json: async () => ({ uuid: ME, display_name: "Ben" }) };
      pages++;
      return {
        ok: true, status: 200,
        json: async () => ({
          values: [{ hash: `h${pages}`, message: "m", date: "2026-12-05T12:00:00+00:00", author: { user: { uuid: ME } }, links: { html: { href: "u" } } }],
          next: `https://api.bitbucket.org/2.0/repositories/theotech/r/commits?page=${pages + 1}`,
        }),
      };
    };
    const client = createBitbucketClient({ token: TOKEN, workspaces: [], fetchImpl });
    await client.listMyCommits("theotech/r", new Date("2026-12-03T05:00:00Z"), new Date("2026-12-04T05:00:00Z"), []);
    expect(pages).toBe(10);
  });

  it("returns only my commits inside the day", async () => {
    const c = (hash: string, date: string, uuid = ME) => ({ hash, message: hash, date, author: { user: { uuid } }, links: { html: { href: hash } } });
    const { fetchImpl } = fakeFetch({
      "/2.0/user": { uuid: ME, display_name: "Ben" },
      "/commits": { values: [c("late", "2026-12-04T06:00:00Z"), c("in", "2026-12-03T15:00:00Z"), c("theirs", "2026-12-03T16:00:00Z", OTHER), c("old", "2026-12-02T15:00:00Z")] },
    });
    const client = createBitbucketClient({ token: TOKEN, workspaces: [], fetchImpl });
    const commits = await client.listMyCommits("theotech/r", new Date("2026-12-03T05:00:00Z"), new Date("2026-12-04T05:00:00Z"), []);
    expect(commits.map((x) => x.sha)).toEqual(["in"]);
  });

  it("labels day commits with the branch of the PR that contains them", async () => {
    const c = (hash: string) => ({ hash, message: hash, date: "2026-12-03T15:00:00Z", author: { user: { uuid: ME } }, links: { html: { href: hash } } });
    const { fetchImpl, calls } = fakeFetch({
      "/2.0/user": { uuid: ME, display_name: "Ben" },
      "/pullrequests/5/commits": { values: [{ hash: "on-branch" }] },
      "/commits?": { values: [c("on-branch"), c("elsewhere")] },
    });
    const client = createBitbucketClient({ token: TOKEN, workspaces: [], fetchImpl });
    const commits = await client.listMyCommits("theotech/r", new Date("2026-12-03T05:00:00Z"), new Date("2026-12-04T05:00:00Z"), [{ number: 5, branch: "feat/x" }]);
    expect(commits.map((x) => [x.sha, x.branch])).toEqual([["on-branch", "feat/x"], ["elsewhere", null]]);
    expect(calls.filter((x) => x.url.includes("/pullrequests/5/commits"))).toHaveLength(1);
  });

  it("lists repos from env workspaces plus extra owners, de-duplicated", async () => {
    const { fetchImpl, calls } = fakeFetch({
      "/repositories/theotech?": { values: [{ full_name: "theotech/a", is_private: true, links: { html: { href: "a" } } }] },
      "/repositories/acme?": { values: [{ full_name: "acme/b", is_private: false, links: { html: { href: "b" } } }] },
    });
    const client = createBitbucketClient({ token: TOKEN, workspaces: ["theotech"], fetchImpl });
    const repos = await client.listRepos(["acme", "TheoTech"]);
    expect(repos.map((r) => r.repo)).toEqual(["theotech/a", "acme/b"]);
    expect(calls.filter((x) => x.url.includes("/repositories/theotech?"))).toHaveLength(1);
  });

  it("treats a 403 on one repo as that repo's error, not a bad key", async () => {
    const { fetchImpl } = fakeFetch({
      "/2.0/user": { uuid: ME, display_name: "Ben" },
      "/repositories/other/locked/pullrequests": 403,
    });
    const client = createBitbucketClient({ token: TOKEN, workspaces: [], fetchImpl });
    const err = await client.listPullRequests("other/locked", new Date("2026-11-01T00:00:00Z")).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.name).not.toBe("HostAuthError");
    expect(err.message).toContain("403");
  });

  it("throws HostAuthError on 401/403 without leaking the token", async () => {
    const { fetchImpl } = fakeFetch({ "/2.0/user": 401 });
    const client = createBitbucketClient({ token: TOKEN, workspaces: [], fetchImpl });
    const err = await client.me().catch((e) => e);
    expect(err).toBeInstanceOf(HostAuthError);
    expect(String(err.message)).not.toContain(TOKEN);
  });
});
