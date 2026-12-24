import { describe, it, expect } from "vitest";
import { createGithubClient, mapGithubComment, mapGithubCommit, mapGithubPr, mapGithubRepo } from "./github";
import { HostAuthError, type FetchImpl } from "./types";

const TOKEN = "gho_secret_token";

const pull = (over: Record<string, unknown> = {}) => ({
  number: 7,
  title: "Add Today page",
  state: "open",
  merged_at: null,
  closed_at: null,
  user: { login: "someone" },
  head: { ref: "feat/today" },
  html_url: "https://github.com/bhdoggett/job-tracker/pull/7",
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-02T10:00:00Z",
  ...over,
});

describe("mapGithubPr", () => {
  it("marks PRs I authored, case-insensitively", () => {
    expect(mapGithubPr(pull({ user: { login: "BHDoggett" } }), [], "bhdoggett", "BHDoggett/Job-Tracker")).toMatchObject({
      host: "github", repo: "bhdoggett/job-tracker", number: 7, state: "open", authorIsMe: true, sourceBranch: "feat/today",
    });
  });
  it("marks PRs I approved using my latest approval", () => {
    const m = mapGithubPr(pull(), [
      { user: { login: "bhdoggett" }, state: "COMMENTED", submitted_at: "2026-12-01T12:00:00Z" },
      { user: { login: "bhdoggett" }, state: "APPROVED", submitted_at: "2026-12-02T09:00:00Z" },
    ], "bhdoggett", "bhdoggett/job-tracker");
    expect(m?.approvedByMe).toBe(true);
    expect(m?.approvedAt?.toISOString()).toBe("2026-12-02T09:00:00.000Z");
  });
  it("ignores comment-only reviews", () => {
    expect(mapGithubPr(pull(), [{ user: { login: "bhdoggett" }, state: "COMMENTED", submitted_at: "x" }], "bhdoggett", "o/r")).toBeNull();
  });
  it("maps merged and declined", () => {
    const merged = mapGithubPr(pull({ state: "closed", merged_at: "2026-12-03T00:00:00Z", closed_at: "2026-12-03T00:00:00Z", user: { login: "bhdoggett" } }), [], "bhdoggett", "o/r");
    expect(merged).toMatchObject({ state: "merged" });
    expect(merged?.closedAt?.toISOString()).toBe("2026-12-03T00:00:00.000Z");
    expect(mapGithubPr(pull({ state: "closed", closed_at: "2026-12-03T00:00:00Z", user: { login: "bhdoggett" } }), [], "bhdoggett", "o/r")?.state).toBe("declined");
  });
});

it("mapGithubCommit keeps the first message line", () => {
  expect(mapGithubCommit({ sha: "abc", html_url: "u", commit: { message: "Fix x\n\nbody", author: { date: "2026-12-03T15:00:00Z" } } }, "o/r", "feat/x"))
    .toMatchObject({ host: "github", repo: "o/r", sha: "abc", message: "Fix x", url: "u", branch: "feat/x" });
});

it("mapGithubRepo", () => {
  expect(mapGithubRepo({ full_name: "BHDoggett/Job-Tracker", private: false, html_url: "u" }))
    .toEqual({ host: "github", repo: "bhdoggett/job-tracker", url: "u", private: false });
});

function fakeFetch(routes: [string, unknown | number][]) {
  const calls: { url: string; auth?: string }[] = [];
  const fetchImpl: FetchImpl = async (url, init) => {
    calls.push({ url, auth: init?.headers?.Authorization });
    const hit = routes.find(([k]) => url.includes(k));
    const body = hit ? hit[1] : 404;
    if (typeof body === "number") return { ok: false, status: body, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  };
  return { fetchImpl, calls };
}

describe("createGithubClient", () => {
  const getToken = async () => TOKEN;

  it("sends the token and reads me()", async () => {
    const { fetchImpl, calls } = fakeFetch([["/user", { login: "bhdoggett", name: "Ben" }]]);
    const client = createGithubClient({ getToken, fetchImpl });
    expect(await client.me()).toEqual({ id: "bhdoggett", name: "Ben" });
    expect(calls[0].auth).toBe(`Bearer ${TOKEN}`);
  });

  it("lists my PRs updated since, fetching reviews only for others' PRs", async () => {
    const { fetchImpl, calls } = fakeFetch([
      ["/pulls/9/reviews", [{ user: { login: "bhdoggett" }, state: "APPROVED", submitted_at: "2026-12-02T00:00:00Z" }]],
      ["/pulls/8/reviews", []],
      ["/pulls?", [
        pull({ number: 10, user: { login: "bhdoggett" } }),
        pull({ number: 9 }),
        pull({ number: 8 }),
        pull({ number: 1, updated_at: "2026-01-01T00:00:00Z", user: { login: "bhdoggett" } }),
      ]],
      ["/user", { login: "bhdoggett", name: "Ben" }],
    ]);
    const client = createGithubClient({ getToken, fetchImpl });
    const prs = await client.listPullRequests("bhdoggett/job-tracker", new Date("2026-11-01T00:00:00Z"));
    expect(prs.map((p) => p.number)).toEqual([10, 9]);
    expect(calls.some((c) => c.url.includes("/pulls/10/reviews"))).toBe(false);
  });

  it("lists my commits on the default branch and in my PRs, labelled with the PR's branch, de-duplicated", async () => {
    const commit = (sha: string, date = "2026-12-03T15:00:00Z", login = "bhdoggett") =>
      ({ sha, html_url: sha, author: { login }, commit: { message: sha, author: { date } } });
    const { fetchImpl, calls } = fakeFetch([
      ["/pulls/7/commits", [commit("b"), commit("c"), commit("old", "2026-11-01T00:00:00Z"), commit("theirs", undefined, "someone")]],
      ["/commits?author=", [commit("a"), commit("b")]],
      ["/user", { login: "bhdoggett", name: "Ben" }],
    ]);
    const client = createGithubClient({ getToken, fetchImpl });
    const commits = await client.listMyCommits("o/r", new Date("2026-12-03T05:00:00Z"), new Date("2026-12-04T05:00:00Z"), [{ number: 7, branch: "feat/x" }]);
    expect(commits.map((c) => [c.sha, c.branch])).toEqual([["a", null], ["b", "feat/x"], ["c", "feat/x"]]);
    expect(calls.find((c) => c.url.includes("/commits?author="))!.url).toContain("author=bhdoggett");
  });

  it("re-reads the token once on 401, then throws HostAuthError without the token", async () => {
    let reads = 0;
    const { fetchImpl } = fakeFetch([["/user", 401]]);
    const client = createGithubClient({ getToken: async () => { reads++; return TOKEN; }, fetchImpl });
    const err = await client.me().catch((e) => e);
    expect(err).toBeInstanceOf(HostAuthError);
    expect(reads).toBe(2);
    expect(String(err.message)).not.toContain(TOKEN);
  });

  it("throws HostAuthError when gh has no token", async () => {
    const client = createGithubClient({ getToken: async () => { throw new HostAuthError("GitHub CLI not logged in"); }, fetchImpl: fakeFetch([]).fetchImpl });
    await expect(client.me()).rejects.toBeInstanceOf(HostAuthError);
  });
});

describe("GitHub PR comments", () => {
  const user = (login: string, type = "User") => ({ login, type });
  const issueComment = (id: number, login = "reviewer", body = "Why is this here?", type = "User") => ({
    id, user: user(login, type), body, created_at: "2026-12-03T10:00:00Z", html_url: `https://github.com/o/r/pull/7#issuecomment-${id}`,
  });

  it("marks GitHub in_reply_to_id as reply and Bot users as bots", () => {
    const reply = mapGithubComment(
      { id: 5, user: user("bhdoggett"), body: "[CLAUDE]: fixed", created_at: "2026-12-03T10:00:00Z", html_url: "u", in_reply_to_id: 4 },
      "BHDoggett",
      "review_comment"
    );
    expect(reply).toMatchObject({ id: "gh-rc:5", authorIsMe: true, isReply: true, authorIsBot: false, deleted: false });
    const bot = mapGithubComment(issueComment(6, "coderabbitai[bot]", "LGTM", "Bot"), "bhdoggett", "issue");
    expect(bot).toMatchObject({ id: "gh-i:6", authorIsBot: true });
  });

  it("drops review entries with an empty body", () => {
    expect(mapGithubComment({ id: 9, user: user("reviewer"), body: "", submitted_at: "2026-12-03T10:00:00Z", html_url: "u" }, "me", "review")).toBeNull();
    expect(mapGithubComment({ id: 9, user: user("reviewer"), body: "Looks off", submitted_at: "2026-12-03T10:00:00Z", html_url: "u" }, "me", "review"))
      .toMatchObject({ id: "gh-r:9", text: "Looks off", createdAt: new Date("2026-12-03T10:00:00Z") });
  });

  it("merges GitHub issue comments, review comments and non-empty review bodies", async () => {
    const { fetchImpl } = fakeFetch([
      ["/user", { login: "bhdoggett", name: "Ben" }],
      ["/issues/7/comments", [issueComment(1)]],
      ["/pulls/7/comments", [{ id: 2, user: user("reviewer"), body: "Rename", created_at: "2026-12-03T11:00:00Z", html_url: "u2" }]],
      ["/pulls/7/reviews", [
        { id: 3, user: user("reviewer"), body: "Overall: split this PR", submitted_at: "2026-12-03T12:00:00Z", html_url: "u3" },
        { id: 4, user: user("reviewer"), body: "", submitted_at: "2026-12-03T12:00:00Z", html_url: "u4" },
      ]],
    ]);
    const client = createGithubClient({ getToken: async () => TOKEN, fetchImpl });
    const out = await client.listPullRequestComments("o/r", 7);
    expect(out.map((c) => c.id).sort()).toEqual(["gh-i:1", "gh-r:3", "gh-rc:2"]);
  });

  it("pages GitHub comments until a short page", async () => {
    const full = Array.from({ length: 100 }, (_, i) => issueComment(i + 1));
    const { fetchImpl, calls } = fakeFetch([
      ["/user", { login: "bhdoggett", name: "Ben" }],
      ["/issues/7/comments?per_page=100&page=2", [issueComment(101)]],
      ["/issues/7/comments?per_page=100&page=1", full],
      ["/pulls/7/comments", []],
      ["/pulls/7/reviews", []],
    ]);
    const client = createGithubClient({ getToken: async () => TOKEN, fetchImpl });
    const out = await client.listPullRequestComments("o/r", 7);
    expect(out).toHaveLength(101);
    expect(calls.filter((c) => c.url.includes("/issues/7/comments"))).toHaveLength(2);
  });
});
