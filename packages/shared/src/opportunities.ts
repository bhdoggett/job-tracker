/** Types for the opportunity finder: job listings found by web search, checked live and scored. */

export type OpportunityVerdict = "open" | "closed" | "unverified";
export type OpportunityFit = "strong" | "possible" | "rejected";
export type OpportunityStatus = "new" | "saved" | "applied" | "dismissed";
export type OpportunityRunTrigger = "manual" | "schedule" | "recheck" | "rescore";

export interface OpportunityQuery {
  label: string;
  query: string;
  includeDomains?: string[];
}

export interface Opportunity {
  id: number;
  url: string;
  title: string;
  employer: string | null;
  excerpt: string;
  sources: string[];
  duplicates: string[];
  verdict: OpportunityVerdict;
  verdictReason: string;
  httpStatus: number | null;
  datePosted: string | null;
  validThrough: string | null;
  fit: OpportunityFit;
  fitReasons: string[];
  /** Claude's 0-1 answer to each scoring question, or null before scoring. */
  answers: Record<string, number> | null;
  summary: string | null;
  /** 0 to about 1.15; higher is better. Null before scoring. */
  score: number | null;
  /** A failed hard requirement (location, values...), or null. */
  gate: string | null;
  scoredAt: string | null;
  status: OpportunityStatus;
  statusChangedAt: string | null;
  firstSeenAt: string;
  lastCheckedAt: string;
}

export interface OpportunitySettings {
  queries: OpportunityQuery[];
  candidate: string;
  priorities: string;
  location: string;
  maxAgeDays: number;
  autoRunDays: number;
  updatedAt: string;
}

export interface OpportunityRun {
  id: number;
  trigger: OpportunityRunTrigger;
  state: "running" | "succeeded" | "failed";
  provider: string | null;
  found: number;
  added: number;
  open: number;
  closed: number;
  unverified: number;
  scored: number;
  log: string[];
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface OpportunityFinderStatus {
  search: "exa" | "claude" | null;
  scoring: boolean;
  hint: string | null;
}

export interface OpportunitiesResponse {
  opportunities: Opportunity[];
  status: OpportunityFinderStatus;
  lastRun: OpportunityRun | null;
  running: boolean;
}
