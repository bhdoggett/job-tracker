// Ported from the swamp job-search workflow's job_rank.ts. Answers are 0-1
// probabilities, one per question in score.ts.

export type Answers = Record<string, number>;

export const ATTENTION_LIMIT = 0.6;
export const VALUES_CONFLICT_LIMIT = 0.6;
export const LOCATION_MINIMUM = 0.5;
export const SINGLE_POSTING_MINIMUM = 0.2;

const REQUIRED = [
  "attention",
  "values_conflict",
  "location_fit",
  "single_posting",
  "impact",
  "creative",
  "values_fit",
  "resume_fit",
] as const;

/**
 * Weigh the answers by the user's priorities. Either passion (impact or
 * creative work) can carry a job, and a small bonus rewards jobs with both.
 * Returns null when an answer is missing.
 */
export function rank(answers: Answers): number | null {
  if (REQUIRED.some((id) => typeof answers[id] !== "number")) return null;
  const { impact, creative, values_fit, resume_fit } = answers;
  const passion = Math.max(impact, creative) + 0.3 * Math.min(impact, creative);
  return passion * 0.5 + values_fit * 0.2 + resume_fit * 0.3;
}

/** Why a job fails a hard requirement, which no score can make up for. */
export function gateReason(answers: Answers): string | null {
  if (answers.single_posting < SINGLE_POSTING_MINIMUM) return "not a single job posting";
  if (answers.location_fit < LOCATION_MINIMUM) return "location does not work";
  if (answers.attention > ATTENTION_LIMIT) return "attention business";
  if (answers.values_conflict > VALUES_CONFLICT_LIMIT) return "conflicts with your values";
  return null;
}
