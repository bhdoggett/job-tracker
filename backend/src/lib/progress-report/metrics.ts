import type { ProgressLogKind, ReportMetrics } from "@job-tracker/shared";
import type { pullRequests } from "../../db/schema/index";
import type { HostComment } from "../hosts/types";

export interface PrWithComments {
  pr: typeof pullRequests.$inferSelect;
  /** null = the host fetch failed. */
  comments: HostComment[] | null;
}

type PrMetrics = Pick<
  ReportMetrics,
  | "prsOpened" | "prsMerged" | "prsDeclined" | "reviewerComments" | "commentsPerPr" | "topPr"
  | "prsOver15Comments" | "myReplies" | "claudeTaggedShare" | "unfetchedPrs"
>;

const OVER_LIMIT = 15;
const TAG = /^\s*(\[claude\]|claude:|claude says\b)/i;

/** A reply Claude wrote under my account. */
export function isClaudeTagged(text: string): boolean {
  return TAG.test(text);
}

export const isReviewerComment = (c: HostComment) => !c.authorIsMe && !c.authorIsBot && !c.deleted;
const isMyReply = (c: HostComment) => c.authorIsMe && !c.deleted;

const inRange = (d: Date | null, r: { start: Date; end: Date }) => d !== null && d >= r.start && d < r.end;
const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** PR counts; comment numbers come from the cohort of PRs opened in the range. */
export function prMetrics(prs: PrWithComments[], range: { start: Date; end: Date }): PrMetrics {
  const closed = (state: string) => prs.filter((p) => p.pr.state === state && inRange(p.pr.closedAt, range)).length;
  const cohort = prs.filter((p) => inRange(p.pr.createdAtHost, range));
  const fetched = cohort.filter((p): p is PrWithComments & { comments: HostComment[] } => p.comments !== null);

  const perPr = fetched.map((p) => ({ p, count: p.comments.filter(isReviewerComment).length }));
  const reviewerComments = perPr.reduce((sum, x) => sum + x.count, 0);
  const top = perPr.reduce<(typeof perPr)[number] | null>((best, x) => (x.count > 0 && (!best || x.count > best.count) ? x : best), null);
  const replies = fetched.flatMap((p) => p.comments.filter(isMyReply));
  const tagged = replies.filter((c) => isClaudeTagged(c.text)).length;

  return {
    prsOpened: cohort.length,
    prsMerged: closed("merged"),
    prsDeclined: closed("declined"),
    reviewerComments,
    commentsPerPr: fetched.length > 0 ? round1(reviewerComments / fetched.length) : null,
    topPr: top && { repo: top.p.pr.repo, number: top.p.pr.number, title: top.p.pr.title, url: top.p.pr.url, comments: top.count },
    prsOver15Comments: perPr.filter((x) => x.count > OVER_LIMIT).length,
    myReplies: replies.length,
    claudeTaggedShare: replies.length > 0 ? round2(tagged / replies.length) : null,
    unfetchedPrs: cohort.length - fetched.length,
  };
}

export function hoursFrom(entries: { durationMin: number | null; startedAt: Date | null; endedAt: Date | null }[]): number {
  const minutes = entries.reduce((sum, e) => {
    if (e.durationMin != null) return sum + e.durationMin;
    if (e.startedAt && e.endedAt) return sum + (e.endedAt.getTime() - e.startedAt.getTime()) / 60_000;
    return sum;
  }, 0);
  return round1(minutes / 60);
}

/** Monday of the date's ISO week, as a key. */
function isoWeekKey(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export function logMetrics(logs: { kind: ProgressLogKind; loggedOn: string }[]): Pick<ReportMetrics, "teammatePrsRead" | "weeksWithTeammateRead" | "bugsWithoutAi"> {
  const reads = logs.filter((l) => l.kind === "read_teammate_pr");
  return {
    teammatePrsRead: reads.length,
    weeksWithTeammateRead: new Set(reads.map((l) => isoWeekKey(l.loggedOn))).size,
    bugsWithoutAi: logs.filter((l) => l.kind === "bug_without_ai").length,
  };
}
