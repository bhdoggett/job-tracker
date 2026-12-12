import { describe, it, expect } from "vitest";
import { buildActivity, localDayBounds } from "./activity";
import type { HostCommit, HostPr } from "./hosts/types";

const DATE = "2026-12-02";
const { from, to } = localDayBounds(DATE);
const at = (h: number) => new Date(from.getTime() + h * 3_600_000);

const commit = (over: Partial<HostCommit>): HostCommit => ({
  host: "bitbucket", repo: "theotech/spfio-core", sha: "abc", message: "fix: thing\n\nbody", url: "https://c", at: at(10), branch: null, ...over,
});
const pr = (over: Partial<HostPr & { id: number; taskIds: number[] }>): HostPr & { id: number; taskIds: number[] } => ({
  id: 1, taskIds: [], host: "bitbucket", repo: "theotech/spfio-core", number: 1544, title: "share saveDoc", url: "https://pr",
  state: "open", authorIsMe: true, approvedByMe: false, approvedAt: null, sourceBranch: "refactor/x",
  createdAt: at(-48), updatedAt: at(5), closedAt: null, ...over,
});

describe("localDayBounds", () => {
  it("spans local midnight to the next local midnight", () => {
    expect(from.getHours()).toBe(0);
    expect(from.getDate()).toBe(2);
    expect(to.getTime() - from.getTime()).toBe(24 * 3_600_000);
  });
});

describe("buildActivity", () => {
  it("maps a commit on a PR's branch to that PR and its tasks, with the message's first line", () => {
    const items = buildActivity({ date: DATE, commits: [commit({ branch: "refactor/x" })], prs: [pr({ id: 7, taskIds: [42] })] });
    expect(items).toEqual([
      expect.objectContaining({ kind: "commit", title: "fix: thing", branch: "refactor/x", pullRequestId: 7, taskIds: [42] }),
    ]);
  });

  it("does not match a branch from another repo", () => {
    const items = buildActivity({ date: DATE, commits: [commit({ branch: "refactor/x", repo: "theotech/other" })], prs: [pr({ id: 7 })] });
    expect(items[0]).toMatchObject({ pullRequestId: null, taskIds: [] });
  });

  it("tags items with the project that links the repo, and null for other repos", () => {
    const projects = new Map([["theotech/spfio-core", { id: 3, name: "Spfio" }]]);
    const items = buildActivity({
      date: DATE,
      commits: [commit({}), commit({ repo: "theotech/other" })],
      prs: [],
      projects,
    });
    expect(items.map((i) => [i.repo, i.projectId, i.projectName])).toEqual([
      ["theotech/spfio-core", 3, "Spfio"],
      ["theotech/other", null, null],
    ]);
  });

  it("excludes commits outside the day", () => {
    const items = buildActivity({ date: DATE, commits: [commit({ at: at(-1) }), commit({ at: at(24) })], prs: [] });
    expect(items).toEqual([]);
  });

  it("emits opened, merged and approved items from PR timestamps, sorted by time", () => {
    const items = buildActivity({
      date: DATE,
      commits: [commit({ at: at(12) })],
      prs: [
        pr({ id: 1, number: 1, createdAt: at(9) }),
        pr({ id: 2, number: 2, state: "merged", closedAt: at(15) }),
        pr({ id: 3, number: 3, authorIsMe: false, approvedByMe: true, approvedAt: at(8) }),
        pr({ id: 4, number: 4, state: "declined", closedAt: at(11) }),
        pr({ id: 5, number: 5, authorIsMe: false, approvedByMe: true, createdAt: at(10), approvedAt: at(-30) }),
      ],
    });
    expect(items.map((i) => [i.kind, i.pullRequestId])).toEqual([
      ["approved", 3],
      ["pr_opened", 1],
      ["commit", null],
      ["pr_merged", 2],
    ]);
    expect(items[0]).toMatchObject({ title: "#3 share saveDoc", url: "https://pr" });
  });
});
