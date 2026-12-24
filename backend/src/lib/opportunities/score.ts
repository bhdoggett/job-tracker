import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { CLAUDE_MODEL, FALLBACK_BETA } from "./claude";

// Replaces the swamp workflow's Jev triage step: the same questions, answered
// by Claude as 0-1 probabilities for a batch of listings at once.

export const QUESTIONS: Record<string, string> = {
  attention:
    "Does this employer make money mainly from user attention, engagement, or advertising? Judge the business model, not the mission statement.",
  impact:
    "Does this role's work directly benefit low-income or disadvantaged communities? Judge the actual duties, not the mission statement.",
  values_fit:
    "Considering the employer's business and the actual work, is this job a good match for the person's values (PRIORITIES)? Judge what the job does, not how the employer describes itself.",
  values_conflict:
    "Does the employer's business or this role conflict with what the person (PRIORITIES) wants to avoid, such as manipulative practices or making the world worse?",
  single_posting:
    "Is this a single job posting for one role at one employer, rather than a list of jobs, a search results page, or a general careers page?",
  location_fit:
    "Can a person living at LOCATION take this job? Yes only if it is remote and open to residents of their country, or if its on-site or hybrid location is within commuting distance of LOCATION.",
  creative:
    "Is creative or artistic work, such as music, audio, visual art or design, a core part of this role's daily responsibilities?",
  resume_fit: "Would the person described in CANDIDATE be competitive for this role?",
};

const AnswerSchema = z.object({
  id: z.string(),
  attention: z.number(),
  impact: z.number(),
  values_fit: z.number(),
  values_conflict: z.number(),
  single_posting: z.number(),
  location_fit: z.number(),
  creative: z.number(),
  resume_fit: z.number(),
  summary: z.string(),
});

const BatchSchema = z.object({ results: z.array(AnswerSchema) });

export interface ScoreInput {
  id: string;
  title: string;
  excerpt: string;
}

export interface ScoreResult {
  id: string;
  answers: Record<string, number>;
  summary: string;
}

export interface Profile {
  candidate: string;
  priorities: string;
  location: string;
}

/** Per-listing text sent to Claude; enough to judge, short enough to batch. */
const LISTING_CHARS = 3500;

const clamp = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));

export function systemPrompt(profile: Profile): string {
  const questions = Object.entries(QUESTIONS)
    .map(([id, q]) => `- ${id}: ${q}`)
    .join("\n");
  return [
    "You triage job listings for one job seeker. For each listing, answer every question below with a probability from 0 to 1 that the answer is yes.",
    "Judge only from the listing text given. When the text is thin, answer near 0.5 rather than guessing confidently.",
    "Also write `summary`: one plain sentence, under 25 words, on why this job does or does not suit the person.",
    "",
    `CANDIDATE:\n${profile.candidate || "(not given)"}`,
    "",
    `PRIORITIES:\n${profile.priorities || "(not given)"}`,
    "",
    `LOCATION: ${profile.location || "(not given)"}`,
    "",
    `QUESTIONS:\n${questions}`,
    "",
    "Return one result per listing, with the listing's id unchanged.",
  ].join("\n");
}

export function listingsPrompt(batch: ScoreInput[]): string {
  return batch
    .map((l) => `<listing id="${l.id}">\nTITLE: ${l.title}\n${l.excerpt.slice(0, LISTING_CHARS)}\n</listing>`)
    .join("\n\n");
}

/** Score one batch of listings. Listings Claude leaves out are not returned. */
export async function scoreBatch(
  client: Anthropic,
  profile: Profile,
  batch: ScoreInput[]
): Promise<ScoreResult[]> {
  const response = await client.beta.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(BatchSchema) },
    system: systemPrompt(profile),
    messages: [{ role: "user", content: listingsPrompt(batch) }],
  });
  if (response.stop_reason !== "end_turn" || !response.parsed_output) {
    throw new Error(`Claude scoring stopped: ${response.stop_reason}`);
  }
  const ids = new Set(batch.map((l) => l.id));
  return response.parsed_output.results
    .filter((r) => ids.has(r.id))
    .map(({ id, summary, ...answers }) => ({
      id,
      summary: summary.trim(),
      answers: Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, clamp(v)])),
    }));
}
