import { describe, it, expect } from "vitest";
import type { ReportMetrics, ReportThemes } from "@job-tracker/shared";
import { buildSummary } from "./summary";

const metrics = (over: Partial<ReportMetrics> = {}): ReportMetrics => ({
  prsOpened: 3, prsMerged: 1, prsDeclined: 1, reviewerComments: 22, commentsPerPr: 7.3,
  topPr: { repo: "theotech/spfio-core", number: 1544, title: "share saveDoc", url: "https://x/1544", comments: 20 },
  prsOver15Comments: 1, myReplies: 4, claudeTaggedShare: 0.5, linesAdded: 400, testLinesAdded: 100, testShare: 0.25,
  hours: 41.5, teammatePrsRead: 3, weeksWithTeammateRead: 2, bugsWithoutAi: 1, unfetchedPrs: 0, skippedRepos: [], ...over,
});
const themes: ReportThemes = {
  basis: "month", model: "claude-opus-5-5", counts: { wrong_layer: 2, reinvented: 1, naming: 4 }, quotes: [],
  aiInventionFlags: [], selfReviewAsks: [], goalsNote: "- Goal 1: three comments.",
};

describe("buildSummary", () => {
  it("names the month, the top PR and each goal", () => {
    const md = buildSummary("2026-12-01", metrics(), themes, null);
    expect(md).toContain("# Progress report: December 2026");
    expect(md).toContain("[theotech/spfio-core#1544 share saveDoc](https://x/1544)");
    expect(md).toContain("Goal 1");
    expect(md).toContain("3 this month"); // wrong_layer + reinvented + new_concept
    expect(md).toContain("50% in my own words");
    expect(md).toContain("- Goal 1: three comments.");
  });

  it("shows a dash for metrics that were not measured", () => {
    const md = buildSummary("2026-05-01", metrics({ prsMerged: null, hours: null, topPr: null }), null, null);
    expect(md).toContain("1 merged".replace("1", "—"));
    expect(md).toMatch(/Hours: —/);
  });

  it("includes the themes error and skipped repos", () => {
    const md = buildSummary("2026-12-01", metrics({ skippedRepos: ["theotech/spfio-lambdas"], unfetchedPrs: 2 }), null, "ANTHROPIC_API_KEY is not set");
    expect(md).toContain("Themes missing: ANTHROPIC_API_KEY is not set");
    expect(md).toContain("theotech/spfio-lambdas");
    expect(md).toContain("2 PRs");
  });

  it("labels seed theme counts as a two-month period", () => {
    const md = buildSummary("2026-11-01", metrics(), { ...themes, basis: "period" }, null);
    expect(md).toContain("3 this period (Nov–Dec)");
  });

  it("renders the narrative sections", () => {
    const md = buildSummary("2026-12-01", metrics(), themes, null, {
      summary: "Steady month.", concerns: ["Test share fell to 25%."], improvements: ["Naming comments down."],
      nextGoals: [{ text: "Test share back to 40%", metric: "test_share", direction: "at_least", target: 0.4 }],
      retrospective: [
        { goal: { text: "No AI inventions", metric: "ai_invention_flags", direction: "at_most", target: 0 }, actual: 0, met: true },
        { goal: { text: "Fewer layering comments", metric: "goal1_themes", direction: "at_most", target: 2 }, actual: 3, met: false },
        { goal: { text: "Own words", metric: "own_words_share", direction: "at_least", target: 0.5 }, actual: null, met: null },
      ],
      retrospectiveNote: "Met 1 of 3.",
    });
    expect(md).toContain("## Summary\nSteady month.");
    expect(md).toContain("## Concerns\n- Test share fell to 25%.");
    expect(md).toContain("## Improvements\n- Naming comments down.");
    expect(md).toContain("- Met: No AI inventions (0, target at most 0)");
    expect(md).toContain("- Missed: Fewer layering comments (3, target at most 2)");
    expect(md).toContain("- Unknown: Own words (no data, target at least 50%)");
    expect(md).toContain("Met 1 of 3.");
    expect(md).toContain("## Goals for next month\n- Test share back to 40% (at least 40%)");
  });
});
