import type { GoalMetric, ReportGoal, ReportMetrics, ReportNarrative, ReportThemes } from "@job-tracker/shared";
import { monthRange } from "./months";

const dash = "—";
const num = (n: number | null) => (n === null ? dash : String(n));
const pct = (n: number | null) => (n === null ? dash : `${Math.round(n * 100)}%`);

const SHARES: GoalMetric[] = ["own_words_share", "test_share"];
const goalValue = (metric: GoalMetric, n: number) => (SHARES.includes(metric) ? pct(n) : String(n));
const target = (g: ReportGoal) => `${g.direction === "at_most" ? "at most" : "at least"} ${goalValue(g.metric, g.target)}`;

function narrativeLines(n: ReportNarrative): string[] {
  const out: string[] = [];
  if (n.summary) out.push("", "## Summary", n.summary);
  if (n.concerns.length > 0) out.push("", "## Concerns", ...n.concerns.map((c) => `- ${c}`));
  if (n.improvements.length > 0) out.push("", "## Improvements", ...n.improvements.map((c) => `- ${c}`));
  if (n.retrospective.length > 0) {
    out.push("", "## Last month's goals");
    for (const r of n.retrospective) {
      const status = r.met === null ? "Unknown" : r.met ? "Met" : "Missed";
      const actual = r.actual === null ? "no data" : goalValue(r.goal.metric, r.actual);
      out.push(`- ${status}: ${r.goal.text} (${actual}, target ${target(r.goal)})`);
    }
    if (n.retrospectiveNote) out.push("", n.retrospectiveNote);
  }
  if (n.nextGoals.length > 0) out.push("", "## Goals for next month", ...n.nextGoals.map((g) => `- ${g.text} (${target(g)})`));
  return out;
}

/** Markdown summary, built by code from the numbers, themes and narrative. */
export function buildSummary(
  month: string,
  m: ReportMetrics,
  t: ReportThemes | null,
  themesError: string | null,
  narrative: ReportNarrative | null = null
): string {
  const label = monthRange(month).start.toLocaleString("en-US", { month: "long", year: "numeric" });
  const goal1 = t ? (t.counts.wrong_layer ?? 0) + (t.counts.reinvented ?? 0) + (t.counts.new_concept ?? 0) : null;
  const ownWords = m.claudeTaggedShare === null ? null : 1 - m.claudeTaggedShare;
  const start = monthRange(month).start;
  const short = (d: Date) => d.toLocaleString("en-US", { month: "short" });
  const span = t?.basis === "period"
    ? `this period (${short(start)}–${short(new Date(start.getFullYear(), start.getMonth() + 1, 1))})`
    : "this month";
  const top = m.topPr ? `; most commented: [${m.topPr.repo}#${m.topPr.number} ${m.topPr.title}](${m.topPr.url}) with ${m.topPr.comments}` : "";

  const lines = [
    `# Progress report: ${label}`,
    ...(narrative ? narrativeLines(narrative) : []),
    "",
    "## Numbers",
    `- PRs: ${num(m.prsOpened)} opened, ${num(m.prsMerged)} merged, ${num(m.prsDeclined)} declined`,
    `- Reviewer comments: ${num(m.reviewerComments)} (${num(m.commentsPerPr)} per PR)${top}`,
    `- Test share of lines added: ${pct(m.testShare)}`,
    `- Hours: ${num(m.hours)}`,
    "",
    "## 2027 goals",
    `- Goal 1, wrong_layer + reinvented + new_concept: ${goal1 === null ? dash : `${goal1} ${span}`} (target: under 5 a two-month period)`,
    `- Goal 2, "AI made this up" moments: ${t ? t.aiInventionFlags.length : dash}; "did you review your own PR?": ${t ? t.selfReviewAsks.length : dash}`,
    `- Goal 3, replies to the reviewer: ${ownWords === null ? dash : `${pct(ownWords)} in my own words`} (${num(m.myReplies)} replies)`,
    `- Goal 4, teammate PRs read: ${num(m.teammatePrsRead)} in ${num(m.weeksWithTeammateRead)} weeks`,
    `- Goal 5, bugs fixed without AI: ${num(m.bugsWithoutAi)}`,
    `- Goal 6, PRs over 15 reviewer comments: ${num(m.prsOver15Comments)}`,
  ];
  if (t?.goalsNote) lines.push("", "## Themes note", t.goalsNote);
  const notes: string[] = [];
  if (themesError) notes.push(`- Themes missing: ${themesError}`);
  if (m.unfetchedPrs) notes.push(`- Comments could not be loaded for ${m.unfetchedPrs} PRs.`);
  if (m.skippedRepos.length > 0) notes.push(`- Git stats skipped: ${m.skippedRepos.join(", ")}`);
  if (notes.length > 0) lines.push("", "## Gaps", ...notes);
  return lines.join("\n") + "\n";
}
