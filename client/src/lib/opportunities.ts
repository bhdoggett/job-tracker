import type { Opportunity } from "@job-tracker/shared";

export type OpportunityTab = "new" | "saved" | "applied" | "hidden";

/** Shown to the user to look at: not acted on, not closed, passes every rule and gate. */
export function isCandidate(o: Opportunity): boolean {
  return o.status === "new" && o.verdict !== "closed" && o.fit !== "rejected" && !o.gate;
}

/** Which tab a listing lives on. */
export function tabOf(o: Opportunity): OpportunityTab {
  if (o.status === "saved") return "saved";
  if (o.status === "applied") return "applied";
  if (o.status === "new" && isCandidate(o)) return "new";
  return "hidden";
}

/** Why a listing is hidden, in a few words. */
export function hiddenReason(o: Opportunity): string | null {
  if (o.status === "dismissed") return "dismissed";
  if (o.verdict === "closed") return `closed: ${o.verdictReason}`;
  if (o.fit === "rejected") return o.fitReasons.join(", ");
  if (o.gate) return o.gate;
  return null;
}

const FIT_ORDER = { strong: 0, possible: 1, rejected: 2 } as const;
const VERDICT_ORDER = { open: 0, unverified: 1, closed: 2 } as const;

/** Best first: Claude's score, then confirmed open, then the rule-based fit, then newest. */
export function compareOpportunities(a: Opportunity, b: Opportunity): number {
  const as = a.score ?? -1;
  const bs = b.score ?? -1;
  if (as !== bs) return bs - as;
  if (a.verdict !== b.verdict) return VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict];
  if (a.fit !== b.fit) return FIT_ORDER[a.fit] - FIT_ORDER[b.fit];
  return Date.parse(b.firstSeenAt) - Date.parse(a.firstSeenAt);
}

/** Score as a whole percent, capped at 100 (the both-passions bonus can push past 1). */
export function scorePercent(score: number | null): number | null {
  return score === null ? null : Math.round(Math.min(1, Math.max(0, score)) * 100);
}

/** Found within the last `days` days. */
export function isFresh(o: Opportunity, now = Date.now(), days = 7): boolean {
  return now - Date.parse(o.firstSeenAt) < days * 86_400_000;
}

export const ANSWER_LABELS: Record<string, string> = {
  impact: "Helps low-income communities",
  creative: "Creative work",
  values_fit: "Fits your values",
  resume_fit: "Your resume fits",
  location_fit: "Location works",
  single_posting: "A single posting",
  attention: "Attention/ads business",
  values_conflict: "Conflicts with your values",
};

/** Questions where a high answer is bad. */
export const NEGATIVE_ANSWERS = new Set(["attention", "values_conflict"]);
