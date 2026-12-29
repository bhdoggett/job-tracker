import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod";
import {
  GOAL_METRICS, THEME_KEYS, type GoalResult, type ReportMetrics, type ReportNarrative, type ReportThemes, type ThemeKey,
} from "@job-tracker/shared";
import type { HostComment } from "../hosts/types";
import { THEMES_SYSTEM_PROMPT } from "./themes-prompt";

export const THEMES_MODEL = "claude-opus-5-5";
const MAX_QUOTES_PER_THEME = 3;

export interface ThemeInput {
  comment: HostComment;
  pr: { repo: string; number: number; url: string; title: string };
}

export type ThemesClient = Pick<Anthropic, "beta">;

/** What Claude sees besides the comments: this month's numbers, the trend and last month's goal results. */
export interface AnalysisContext {
  month: string;
  metrics: ReportMetrics;
  history: { month: string; metrics: ReportMetrics; themeCounts: ReportThemes["counts"] | null }[];
  retrospective: GoalResult[];
  /** False when the month had no PRs, comments, hours, lines or logs: no call is made. */
  active: boolean;
}

export type NarrativeDraft = Omit<ReportNarrative, "retrospective">;

let sharedClient: ThemesClient | null = null;

/** Process-wide Claude client from .env; null when ANTHROPIC_API_KEY is not set. */
export function getThemesClient(apiKey: string | null): ThemesClient | null {
  if (!apiKey) return null;
  sharedClient ??= new Anthropic({ apiKey });
  return sharedClient;
}

export const themesResponseSchema = z.object({
  assignments: z.array(z.object({ commentId: z.string(), theme: z.enum(THEME_KEYS) })),
  aiInventionIds: z.array(z.string()),
  selfReviewIds: z.array(z.string()),
  goalsNote: z.string(),
  summary: z.string(),
  concerns: z.array(z.string()),
  improvements: z.array(z.string()),
  nextGoals: z.array(z.object({
    text: z.string(),
    metric: z.enum(GOAL_METRICS),
    direction: z.enum(["at_most", "at_least"]),
    target: z.number(),
  })),
  retrospectiveNote: z.string(),
});
export type ThemesResponse = z.infer<typeof themesResponseSchema>;

const emptyThemes = (): ReportThemes => ({
  basis: "month", model: THEMES_MODEL, counts: zeroCounts(), quotes: [], aiInventionFlags: [], selfReviewAsks: [], goalsNote: "",
});

/** A generated month counts every theme, so a theme with no comments reads 0, not "no data". */
const zeroCounts = (): Partial<Record<ThemeKey, number>> => Object.fromEntries(THEME_KEYS.map((k) => [k, 0]));

/** Turns the model's ids into counts and verbatim quotes. Quotes are never model-written. */
export function assembleThemes(inputs: ThemeInput[], raw: ThemesResponse): ReportThemes {
  const byId = new Map(inputs.map((input, i) => [`c${i + 1}`, input]));
  const ref = (input: ThemeInput) => ({ text: input.comment.text, repo: input.pr.repo, prNumber: input.pr.number, url: input.comment.url });

  const themeOf = new Map<string, ThemeKey>();
  for (const a of raw.assignments) if (byId.has(a.commentId) && !themeOf.has(a.commentId)) themeOf.set(a.commentId, a.theme);

  const counts = zeroCounts();
  const quotes: ReportThemes["quotes"] = [];
  for (const theme of THEME_KEYS) {
    const ids = [...themeOf].filter(([, t]) => t === theme).map(([id]) => id);
    if (ids.length === 0) continue;
    counts[theme] = ids.length;
    const picked = ids
      .map((id) => byId.get(id)!)
      .sort((a, b) => b.comment.text.length - a.comment.text.length)
      .slice(0, MAX_QUOTES_PER_THEME);
    quotes.push(...picked.map((input) => ({ theme, ...ref(input) })));
  }
  const flagged = (ids: string[]) => [...new Set(ids)].filter((id) => byId.has(id)).map((id) => ref(byId.get(id)!));

  return {
    basis: "month",
    model: THEMES_MODEL,
    counts,
    quotes,
    aiInventionFlags: flagged(raw.aiInventionIds),
    selfReviewAsks: flagged(raw.selfReviewIds),
    goalsNote: raw.goalsNote.trim(),
  };
}

const IDLE_NARRATIVE: NarrativeDraft = { summary: "No activity this month.", concerns: [], improvements: [], nextGoals: [], retrospectiveNote: "" };

/** One Claude call per report: themes plus the write-up. A month with no activity makes no call. */
export async function buildThemes(
  inputs: ThemeInput[],
  client: ThemesClient | null,
  context: AnalysisContext
): Promise<{ themes: ReportThemes | null; narrative: NarrativeDraft | null; error: string | null }> {
  if (inputs.length === 0 && !context.active) return { themes: emptyThemes(), narrative: { ...IDLE_NARRATIVE }, error: null };
  if (!client) return { themes: null, narrative: null, error: "ANTHROPIC_API_KEY is not set" };

  const comments = inputs.map((input, i) => ({
    id: `c${i + 1}`,
    pr: `${input.pr.repo}#${input.pr.number} ${input.pr.title}`,
    opensThread: !input.comment.isReply,
    text: input.comment.text,
  }));
  try {
    const res = await client.beta.messages.parse({
      model: THEMES_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      system: THEMES_SYSTEM_PROMPT,
      messages: [{
        role: "user",
        content: [
          `Month: ${context.month}`,
          `This month's numbers:\n${JSON.stringify(context.metrics)}`,
          `Previous months (oldest first):\n${JSON.stringify(context.history)}`,
          `Last month's goals, checked against this month's numbers:\n${JSON.stringify(context.retrospective)}`,
          `Reviewer comments this month:\n${JSON.stringify(comments, null, 1)}`,
        ].join("\n\n"),
      }],
      output_config: { format: betaZodOutputFormat(themesResponseSchema) },
    });
    if (res.stop_reason === "refusal") return { themes: null, narrative: null, error: "Claude declined to sort this month's comments" };
    const out = res.parsed_output;
    if (!out) return { themes: null, narrative: null, error: `Claude returned no usable result (stop reason: ${res.stop_reason})` };
    const { summary, concerns, improvements, nextGoals, retrospectiveNote } = out;
    return {
      themes: assembleThemes(inputs, out),
      narrative: { summary: summary.trim(), concerns, improvements, nextGoals, retrospectiveNote: retrospectiveNote.trim() },
      error: null,
    };
  } catch (err) {
    return { themes: null, narrative: null, error: `Claude API call failed: ${(err as Error).message}` };
  }
}
