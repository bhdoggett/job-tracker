import type { GoalMetric, GoalResult, ReportGoal, ReportMetrics, ReportThemes } from "@job-tracker/shared";

/** Checked when the previous report set no goals: the 2027 goals, per month. */
export const DEFAULT_GOALS: ReportGoal[] = [
  { text: "Under 5 wrong_layer, reinvented and new_concept comments a period (2 a month)", metric: "goal1_themes", direction: "at_most", target: 2 },
  { text: 'No "AI made this up" moments', metric: "ai_invention_flags", direction: "at_most", target: 0 },
  { text: 'No "did you review your own PR?"', metric: "self_review_asks", direction: "at_most", target: 0 },
  { text: "Replies to the reviewer mostly in my own words", metric: "own_words_share", direction: "at_least", target: 0.5 },
  { text: "Read one teammate PR a week", metric: "weeks_with_teammate_read", direction: "at_least", target: 4 },
  { text: "One bug fixed without AI", metric: "bugs_without_ai", direction: "at_least", target: 1 },
  { text: "No PR over 15 reviewer comments", metric: "prs_over_15_comments", direction: "at_most", target: 0 },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

export function goalActual(metric: GoalMetric, m: ReportMetrics, t: ReportThemes | null): number | null {
  switch (metric) {
    case "goal1_themes":
      return t ? (t.counts.wrong_layer ?? 0) + (t.counts.reinvented ?? 0) + (t.counts.new_concept ?? 0) : null;
    case "ai_invention_flags":
      return t ? t.aiInventionFlags.length : null;
    case "self_review_asks":
      return t ? t.selfReviewAsks.length : null;
    case "own_words_share":
      return m.claudeTaggedShare === null ? null : round2(1 - m.claudeTaggedShare);
    case "weeks_with_teammate_read":
      return m.weeksWithTeammateRead;
    case "bugs_without_ai":
      return m.bugsWithoutAi;
    case "prs_over_15_comments":
      return m.prsOver15Comments;
    case "test_share":
      return m.testShare;
    case "comments_per_pr":
      return m.commentsPerPr;
  }
}

/** The retrospective: each goal against this month's numbers. */
export function checkGoals(goals: ReportGoal[], m: ReportMetrics, t: ReportThemes | null): GoalResult[] {
  return goals.map((goal) => {
    const actual = goalActual(goal.metric, m, t);
    const met = actual === null ? null : goal.direction === "at_most" ? actual <= goal.target : actual >= goal.target;
    return { goal, actual, met };
  });
}
