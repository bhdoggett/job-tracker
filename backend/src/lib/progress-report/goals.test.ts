import { describe, it, expect } from "vitest";
import type { ReportGoal, ReportMetrics, ReportThemes } from "@job-tracker/shared";
import { checkGoals, DEFAULT_GOALS, goalActual } from "./goals";

const metrics = (over: Partial<ReportMetrics> = {}): ReportMetrics => ({
  prsOpened: 4, prsMerged: 3, prsDeclined: 0, reviewerComments: 12, commentsPerPr: 3, topPr: null, prsOver15Comments: 1,
  myReplies: 10, claudeTaggedShare: 0.3, linesAdded: 100, testLinesAdded: 40, testShare: 0.4, hours: 20,
  teammatePrsRead: 5, weeksWithTeammateRead: 3, bugsWithoutAi: 1, unfetchedPrs: 0, skippedRepos: [], ...over,
});
const themes = (counts: ReportThemes["counts"], flags = 0): ReportThemes => ({
  basis: "month", model: "m", counts, quotes: [], goalsNote: "", selfReviewAsks: [],
  aiInventionFlags: Array.from({ length: flags }, () => ({ text: "t", repo: "r", prNumber: 1, url: "u" })),
});

describe("goalActual", () => {
  it("reads each metric", () => {
    const m = metrics();
    const t = themes({ wrong_layer: 2, reinvented: 1, new_concept: 1, naming: 9 }, 2);
    expect(goalActual("goal1_themes", m, t)).toBe(4);
    expect(goalActual("ai_invention_flags", m, t)).toBe(2);
    expect(goalActual("self_review_asks", m, t)).toBe(0);
    expect(goalActual("own_words_share", m, t)).toBe(0.7);
    expect(goalActual("weeks_with_teammate_read", m, t)).toBe(3);
    expect(goalActual("bugs_without_ai", m, t)).toBe(1);
    expect(goalActual("prs_over_15_comments", m, t)).toBe(1);
    expect(goalActual("test_share", m, t)).toBe(0.4);
    expect(goalActual("comments_per_pr", m, t)).toBe(3);
  });

  it("is null when the number is missing", () => {
    expect(goalActual("goal1_themes", metrics(), null)).toBeNull();
    expect(goalActual("own_words_share", metrics({ claudeTaggedShare: null }), null)).toBeNull();
  });
});

describe("checkGoals", () => {
  it("marks met, missed and unknown", () => {
    const goals: ReportGoal[] = [
      { text: "Keep layering comments to 2", metric: "goal1_themes", direction: "at_most", target: 2 },
      { text: "Read a teammate PR most weeks", metric: "weeks_with_teammate_read", direction: "at_least", target: 3 },
      { text: "No AI inventions", metric: "ai_invention_flags", direction: "at_most", target: 0 },
    ];
    const results = checkGoals(goals, metrics(), null);
    expect(results.map((r) => [r.actual, r.met])).toEqual([[null, null], [3, true], [null, null]]);
    const withThemes = checkGoals(goals, metrics(), themes({ wrong_layer: 3 }));
    expect(withThemes.map((r) => r.met)).toEqual([false, true, true]);
  });

  it("default goals come from the 2027 list", () => {
    expect(DEFAULT_GOALS.map((g) => [g.metric, g.direction, g.target])).toEqual([
      ["goal1_themes", "at_most", 2],
      ["ai_invention_flags", "at_most", 0],
      ["self_review_asks", "at_most", 0],
      ["own_words_share", "at_least", 0.5],
      ["weeks_with_teammate_read", "at_least", 4],
      ["bugs_without_ai", "at_least", 1],
      ["prs_over_15_comments", "at_most", 0],
    ]);
  });
});
