import { describe, it, expect } from "vitest";
import type { HostComment } from "../hosts/types";
import { THEME_KEYS, type ReportMetrics } from "@job-tracker/shared";

const ZERO = Object.fromEntries(THEME_KEYS.map((k) => [k, 0]));
import { assembleThemes, buildThemes, THEMES_MODEL, type AnalysisContext, type ThemeInput, type ThemesClient, type ThemesResponse } from "./themes";

const comment = (n: number, text: string): HostComment => ({
  id: `bb:${n}`, authorIsMe: false, authorIsBot: false, text, createdAt: new Date(2026, 11, n), isReply: false, deleted: false, url: `https://x/c${n}`,
});
const pr = { repo: "theotech/spfio-core", number: 1544, url: "https://x/pr/1544", title: "refactor: share saveDoc" };
const inputs: ThemeInput[] = [
  { comment: comment(1, "This belongs in the feature, not shared code"), pr },
  { comment: comment(2, "We already have a helper for this"), pr },
  { comment: comment(3, "Where does this rule come from? Did Claude make it up?"), pr },
  { comment: comment(4, "Rename"), pr },
  { comment: comment(5, "Wrong place again, move it out of the shared folder please"), pr },
];
const raw = (over: Partial<ThemesResponse> = {}): ThemesResponse => ({
  assignments: [
    { commentId: "c1", theme: "wrong_layer" },
    { commentId: "c2", theme: "reinvented" },
    { commentId: "c3", theme: "assumption" },
    { commentId: "c4", theme: "naming" },
    { commentId: "c5", theme: "wrong_layer" },
  ],
  aiInventionIds: ["c3"],
  selfReviewIds: [],
  goalsNote: "Goal 1: 3 comments this month.",
  summary: "A steady month.",
  concerns: ["Test share fell from 53% to 40%."],
  improvements: ["Fewer naming comments."],
  nextGoals: [{ text: "Keep layering comments to 2", metric: "goal1_themes", direction: "at_most", target: 2 }],
  retrospectiveNote: "Met 1 of 2.",
  ...over,
});
const metrics = { prsOpened: 2, reviewerComments: 5, testShare: 0.4 } as ReportMetrics;
const ctx = (over: Partial<AnalysisContext> = {}): AnalysisContext => ({
  month: "2026-12-01", metrics, history: [{ month: "2026-11-01", metrics, themeCounts: { naming: 4 } }],
  retrospective: [{ goal: { text: "No AI inventions", metric: "ai_invention_flags", direction: "at_most", target: 0 }, actual: 1, met: false }],
  active: true, ...over,
});

function fakeClient(result: unknown | Error) {
  const calls: Record<string, unknown>[] = [];
  const client = {
    beta: {
      messages: {
        parse: async (params: Record<string, unknown>) => {
          calls.push(params);
          if (result instanceof Error) throw result;
          return result;
        },
      },
    },
  } as unknown as ThemesClient;
  return { client, calls };
}

describe("assembleThemes", () => {
  it("counts per theme and quotes verbatim, longest first", () => {
    const t = assembleThemes(inputs, raw());
    expect(t.counts).toEqual({ ...ZERO, wrong_layer: 2, reinvented: 1, assumption: 1, naming: 1 });
    const wrong = t.quotes.filter((q) => q.theme === "wrong_layer");
    expect(wrong.map((q) => q.text)).toEqual([
      "Wrong place again, move it out of the shared folder please",
      "This belongs in the feature, not shared code",
    ]);
    expect(wrong[0]).toMatchObject({ repo: "theotech/spfio-core", prNumber: 1544, url: "https://x/c5" });
    expect(t.aiInventionFlags).toEqual([{ text: inputs[2].comment.text, repo: "theotech/spfio-core", prNumber: 1544, url: "https://x/c3" }]);
    expect(t).toMatchObject({ basis: "month", model: THEMES_MODEL, goalsNote: "Goal 1: 3 comments this month." });
  });

  it("keeps at most 3 quotes per theme", () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ comment: comment(i + 1, "x".repeat(i + 1)), pr }));
    const t = assembleThemes(five, raw({ assignments: five.map((_, i) => ({ commentId: `c${i + 1}`, theme: "naming" as const })), aiInventionIds: [] }));
    expect(t.counts.naming).toBe(5);
    expect(t.quotes).toHaveLength(3);
  });

  it("first theme wins for a repeated id; unknown ids are dropped", () => {
    const t = assembleThemes(inputs, raw({
      assignments: [{ commentId: "c1", theme: "wrong_layer" }, { commentId: "c1", theme: "naming" }, { commentId: "c99", theme: "hygiene" }],
      aiInventionIds: ["c99"],
    }));
    expect(t.counts).toEqual({ ...ZERO, wrong_layer: 1 });
    expect(t.aiInventionFlags).toEqual([]);
  });
});

describe("buildThemes", () => {
  it("makes no call for a month with no activity", async () => {
    const { client, calls } = fakeClient(new Error("should not be called"));
    const out = await buildThemes([], client, ctx({ active: false }));
    expect(calls).toHaveLength(0);
    expect(out.error).toBeNull();
    expect(out.themes).toMatchObject({ basis: "month", counts: {}, quotes: [] });
    expect(out.narrative).toEqual({ summary: "No activity this month.", concerns: [], improvements: [], nextGoals: [], retrospectiveNote: "" });
  });

  it("calls Claude for the write-up when there was activity but no reviewer comments", async () => {
    const { client, calls } = fakeClient({ stop_reason: "end_turn", parsed_output: raw({ assignments: [], aiInventionIds: [] }) });
    const out = await buildThemes([], client, ctx());
    expect(calls).toHaveLength(1);
    expect(out.themes?.counts).toEqual(ZERO);
    expect(out.narrative?.summary).toBe("A steady month.");
  });

  it("reports a missing key", async () => {
    expect(await buildThemes(inputs, null, ctx())).toEqual({ themes: null, narrative: null, error: "ANTHROPIC_API_KEY is not set" });
  });

  it("keeps the API error message", async () => {
    const { client } = fakeClient(new Error("overloaded"));
    expect(await buildThemes(inputs, client, ctx())).toEqual({ themes: null, narrative: null, error: "Claude API call failed: overloaded" });
  });

  it("reports a refusal", async () => {
    const { client } = fakeClient({ stop_reason: "refusal", parsed_output: null });
    const out = await buildThemes(inputs, client, ctx());
    expect(out.themes).toBeNull();
    expect(out.narrative).toBeNull();
    expect(out.error).toMatch(/^Claude declined/);
  });

  it("sends the model, fallback, short ids and returns assembled themes and narrative", async () => {
    const { client, calls } = fakeClient({ stop_reason: "end_turn", parsed_output: raw() });
    const out = await buildThemes(inputs, client, ctx());
    expect(out.narrative).toEqual({
      summary: "A steady month.", concerns: ["Test share fell from 53% to 40%."], improvements: ["Fewer naming comments."],
      nextGoals: [{ text: "Keep layering comments to 2", metric: "goal1_themes", direction: "at_most", target: 2 }],
      retrospectiveNote: "Met 1 of 2.",
    });
    expect(out.error).toBeNull();
    expect(out.themes?.counts.wrong_layer).toBe(2);
    const p = calls[0];
    expect(p).toMatchObject({ model: "claude-opus-5-5", fallbacks: "default", betas: ["server-side-fallback-2026-07-01"], thinking: { type: "adaptive" } });
    const user = JSON.stringify(p.messages);
    expect(user).toContain("c5");
    expect(user).not.toContain("bb:5");
    expect(user).toContain("2026-11-01"); // trend history
    expect(user).toContain("ai_invention_flags"); // retrospective results
  });
});
