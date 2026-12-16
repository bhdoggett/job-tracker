import { describe, it, expect } from "vitest";
import type { HostComment } from "../hosts/types";
import { hoursFrom, isClaudeTagged, logMetrics, prMetrics, type PrWithComments } from "./metrics";

const range = { start: new Date(2026, 11, 1), end: new Date(2027, 0, 1) };
let seq = 0;
const c = (over: Partial<HostComment> = {}): HostComment => ({
  id: `bb:${++seq}`, authorIsMe: false, authorIsBot: false, text: "please move this", createdAt: new Date(2026, 11, 5),
  isReply: false, deleted: false, url: "u", ...over,
});
const pr = (number: number, over: Partial<PrWithComments["pr"]> = {}): PrWithComments["pr"] => ({
  id: number, host: "bitbucket", repo: "theotech/spfio-core", number, title: `PR ${number}`, url: `https://x/${number}`,
  state: "open", authorIsMe: true, approvedByMe: false, approvedAt: null, sourceBranch: null,
  createdAtHost: new Date(2026, 11, 3), updatedAtHost: new Date(2026, 11, 4), closedAt: null, dismissedAt: null,
  syncedAt: new Date(), ...over,
});
const many = (n: number) => Array.from({ length: n }, () => c());

describe("isClaudeTagged", () => {
  it("detects the tag variants", () => {
    expect(isClaudeTagged("[CLAUDE]: done")).toBe(true);
    expect(isClaudeTagged("  claude: done")).toBe(true);
    expect(isClaudeTagged("Claude says this is fine")).toBe(true);
    expect(isClaudeTagged("I asked Claude about it")).toBe(false);
  });
});

describe("prMetrics", () => {
  it("counts the cohort and closes in range", () => {
    const prs: PrWithComments[] = [
      { pr: pr(1, { state: "merged", closedAt: new Date(2026, 11, 10) }), comments: [...many(20), c({ authorIsBot: true }), c({ deleted: true })] },
      { pr: pr(2, { state: "declined", closedAt: new Date(2026, 11, 11) }), comments: many(2) },
      { pr: pr(3), comments: [] },
    ];
    const m = prMetrics(prs, range);
    expect(m).toMatchObject({ prsOpened: 3, prsMerged: 1, prsDeclined: 1, reviewerComments: 22, commentsPerPr: 7.3, prsOver15Comments: 1, unfetchedPrs: 0 });
    expect(m.topPr).toEqual({ repo: "theotech/spfio-core", number: 1, title: "PR 1", url: "https://x/1", comments: 20 });
  });

  it("counts a PR closed in range but opened earlier, without adding it to the cohort", () => {
    const m = prMetrics([{ pr: pr(4, { createdAtHost: new Date(2026, 10, 20), state: "merged", closedAt: new Date(2026, 11, 2) }), comments: many(9) }], range);
    expect(m).toMatchObject({ prsOpened: 0, prsMerged: 1, reviewerComments: 0 });
  });

  it("claudeTaggedShare from my replies, null without replies", () => {
    const mine = (text: string) => c({ authorIsMe: true, text });
    const m = prMetrics([{ pr: pr(5), comments: [mine("[CLAUDE]: a"), mine("Claude: b"), mine("my words"), mine("also mine")] }], range);
    expect(m.myReplies).toBe(4);
    expect(m.claudeTaggedShare).toBe(0.5);
    expect(prMetrics([{ pr: pr(6), comments: [] }], range).claudeTaggedShare).toBeNull();
  });

  it("zero PRs gives zeros and null ratios", () => {
    expect(prMetrics([], range)).toEqual({
      prsOpened: 0, prsMerged: 0, prsDeclined: 0, reviewerComments: 0, commentsPerPr: null, topPr: null,
      prsOver15Comments: 0, myReplies: 0, claudeTaggedShare: null, unfetchedPrs: 0,
    });
  });

  it("a PR whose comments failed to load counts as unfetched", () => {
    const m = prMetrics([{ pr: pr(7), comments: null }, { pr: pr(8), comments: many(4) }], range);
    expect(m).toMatchObject({ unfetchedPrs: 1, reviewerComments: 4, commentsPerPr: 4 });
  });
});

describe("hoursFrom", () => {
  it("uses duration, else end minus start", () => {
    expect(hoursFrom([
      { durationMin: 90, startedAt: null, endedAt: null },
      { durationMin: null, startedAt: new Date(2026, 11, 1, 9), endedAt: new Date(2026, 11, 1, 9, 30) },
      { durationMin: null, startedAt: new Date(2026, 11, 1, 9), endedAt: null },
    ])).toBe(2);
  });
});

describe("logMetrics", () => {
  it("counts reads, distinct ISO weeks and bugs", () => {
    expect(logMetrics([
      { kind: "read_teammate_pr", loggedOn: "2026-12-01" },
      { kind: "read_teammate_pr", loggedOn: "2026-12-03" },
      { kind: "read_teammate_pr", loggedOn: "2026-12-08" },
      { kind: "bug_without_ai", loggedOn: "2026-12-09" },
    ])).toEqual({ teammatePrsRead: 3, weeksWithTeammateRead: 2, bugsWithoutAi: 1 });
  });
});
