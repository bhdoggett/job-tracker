/** Fixed theme categories for reviewer comments. Fixed so months compare. */
export const THEME_KEYS = [
  "wrong_layer",
  "reinvented",
  "new_concept",
  "assumption",
  "correctness",
  "tests_qa",
  "naming",
  "comments",
  "hygiene",
  "product_direction",
  "unclear_intent",
  "other",
] as const;
export type ThemeKey = (typeof THEME_KEYS)[number];

export type ProgressLogKind = "read_teammate_pr" | "bug_without_ai";
export const PROGRESS_LOG_KINDS: readonly ProgressLogKind[] = ["read_teammate_pr", "bug_without_ai"];

export interface PrRef {
  repo: string;
  prNumber: number;
  url: string;
}

/** Numbers computed by code. Null = not measured (seed months). */
export interface ReportMetrics {
  prsOpened: number | null;
  prsMerged: number | null;
  prsDeclined: number | null;
  reviewerComments: number | null;
  commentsPerPr: number | null;
  topPr: { repo: string; number: number; title: string; url: string; comments: number } | null;
  prsOver15Comments: number | null;
  myReplies: number | null;
  claudeTaggedShare: number | null;
  linesAdded: number | null;
  testLinesAdded: number | null;
  testShare: number | null;
  hours: number | null;
  teammatePrsRead: number | null;
  weeksWithTeammateRead: number | null;
  bugsWithoutAi: number | null;
  unfetchedPrs: number | null;
  skippedRepos: string[];
}

export interface ReportThemes {
  /** "period" = counts cover a two-month period (seed rows only). */
  basis: "month" | "period";
  model: string | null;
  /** A missing key means "not counted", shown blank, not zero. */
  counts: Partial<Record<ThemeKey, number>>;
  quotes: ({ theme: ThemeKey; text: string } & PrRef)[];
  aiInventionFlags: ({ text: string } & PrRef)[];
  selfReviewAsks: ({ text: string } & PrRef)[];
  goalsNote: string;
}

/** Metrics a goal can be measured by. Fixed so goals stay checkable by code. */
export const GOAL_METRICS = [
  "goal1_themes",
  "ai_invention_flags",
  "self_review_asks",
  "own_words_share",
  "weeks_with_teammate_read",
  "bugs_without_ai",
  "prs_over_15_comments",
  "test_share",
  "comments_per_pr",
] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];

export interface ReportGoal {
  text: string;
  metric: GoalMetric;
  direction: "at_most" | "at_least";
  target: number;
}

export interface GoalResult {
  goal: ReportGoal;
  /** null when the month has no number for this metric. */
  actual: number | null;
  met: boolean | null;
}

/** Prose write-up. The retrospective is computed by code; the rest is written by Claude. */
export interface ReportNarrative {
  summary: string;
  concerns: string[];
  improvements: string[];
  nextGoals: ReportGoal[];
  retrospective: GoalResult[];
  retrospectiveNote: string;
}

export interface MonthlyReport {
  id: number;
  projectId: number;
  /** First day of the month, YYYY-MM-01. */
  month: string;
  source: "seed" | "generated";
  metrics: ReportMetrics;
  themes: ReportThemes | null;
  themesError: string | null;
  narrative: ReportNarrative | null;
  summaryMd: string;
  generatedAt: string;
}

export interface ProgressLog {
  id: number;
  projectId: number;
  kind: ProgressLogKind;
  loggedOn: string;
  note: string | null;
  url: string | null;
  createdAt: string;
}
