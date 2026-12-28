import type Anthropic from "@anthropic-ai/sdk";
import type { OpportunityQuery } from "../../db/schema/opportunities";
import { CLAUDE_MODEL, FALLBACK_BETA } from "./claude";
import type { Candidate } from "./verify";

export type SearchProvider = "exa" | "claude";

/** Results asked of each query. */
export const RESULTS_PER_QUERY = 25;

export interface Searcher {
  provider: SearchProvider;
  search(query: OpportunityQuery): Promise<Candidate[]>;
}

// ── Exa (what the swamp workflow used) ──────────────────────────────────────

interface ExaResult {
  url?: string;
  title?: string | null;
  text?: string;
  highlights?: string[];
}

export function exaSearcher(apiKey: string, fetchImpl: typeof fetch = fetch): Searcher {
  return {
    provider: "exa",
    async search(q) {
      const res = await fetchImpl("https://api.exa.ai/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": apiKey },
        body: JSON.stringify({
          query: q.query,
          numResults: RESULTS_PER_QUERY,
          type: "auto",
          ...(q.includeDomains?.length ? { includeDomains: q.includeDomains } : {}),
          contents: { text: { maxCharacters: 4000 } },
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) {
        throw new Error(`Exa search "${q.label}" failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
      }
      const body = (await res.json()) as { results?: ExaResult[] };
      return (body.results ?? [])
        .filter((r): r is ExaResult & { url: string } => typeof r.url === "string")
        .map((r) => ({
          url: r.url,
          title: r.title ?? "",
          text: [r.text, ...(r.highlights ?? [])].filter(Boolean).join(" "),
          label: q.label,
        }));
    },
  };
}

// ── Claude web search (works with only an Anthropic credential) ─────────────

const MAX_RESUMES = 4;
/** Cap on candidates one Claude search hands to the live check. */
const MAX_HITS_PER_QUERY = 40;

export function searchPrompt(q: OpportunityQuery): string {
  return [
    `Find current, open job postings for this search: ${q.query}`,
    q.includeDomains?.length ? `Search only these sites: ${q.includeDomains.join(", ")}.` : "",
    "Search several times with different wordings (job title variants, employer types, job boards) to find as many distinct postings as you can, up to " +
      `${RESULTS_PER_QUERY}.`,
    "Prefer the posting's own page (employer careers page, Greenhouse, Lever, Ashby, Workday, Idealist and similar) over aggregator lists or articles. Skip pages that list many jobs.",
    "Be inclusive: list every single posting that might fit, even when you are unsure it is still open or a close match. A later step opens each page to check it and judges the fit, so do not filter for that yourself.",
    "When done, list every posting you found, one per line, exactly in this form and nothing else:",
    "POSTING <url> | <job title> at <employer> | <location>; <one sentence on what the job does>",
  ]
    .filter(Boolean)
    .join("\n");
}

/** `POSTING <url> | <title> | <notes>` lines from Claude's final answer. Notes are optional. */
export function parsePostingLines(text: string): { url: string; title: string; text?: string }[] {
  const out: { url: string; title: string; text?: string }[] = [];
  for (const line of text.split("\n")) {
    const m = line.match(/POSTING\s+(https?:\/\/\S+?)\s*\|\s*([^|]+?)\s*(?:\|\s*(.+))?$/);
    if (!m) continue;
    out.push({ url: m[1].replace(/[)>.,]+$/, ""), title: m[2].trim(), ...(m[3] ? { text: m[3].trim() } : {}) });
  }
  return out;
}

type Block = Anthropic.Beta.Messages.BetaContentBlock;

export function claudeSearcher(client: Anthropic): Searcher {
  return {
    provider: "claude",
    async search(q) {
      const tools: Anthropic.Beta.Messages.BetaToolUnion[] = [
        {
          type: "web_search_20260318",
          name: "web_search",
          max_uses: 6,
          ...(q.includeDomains?.length ? { allowed_domains: q.includeDomains } : {}),
        },
      ];
      const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: "user", content: searchPrompt(q) }];
      const blocks: Block[] = [];
      let container: string | undefined;
      for (let i = 0; i <= MAX_RESUMES; i++) {
        const response = await client.beta.messages.create({
          model: CLAUDE_MODEL,
          max_tokens: 16000,
          betas: [FALLBACK_BETA],
          fallbacks: "default",
          output_config: { effort: "low" },
          tools,
          messages,
          ...(container ? { container } : {}),
        });
        blocks.push(...response.content);
        container = response.container?.id ?? container;
        if (response.stop_reason !== "pause_turn") break;
        // Resume a paused server-tool turn: send it back unchanged.
        messages.push({ role: "assistant", content: response.content });
      }

      const finalText = blocks
        .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n");
      const listed = parsePostingLines(finalText);
      // Claude's list carries notes, so it goes first; raw search hits it left
      // out are kept too, since the live check and scoring filter them anyway.
      const raw = blocks.flatMap((b) =>
        b.type === "web_search_tool_result" && Array.isArray(b.content)
          ? b.content.map((r) => ({ url: r.url, title: r.title, text: "" }))
          : []
      );
      const listedUrls = new Set(listed.map((h) => h.url));
      const rawOnly = [...new Map(raw.filter((h) => !listedUrls.has(h.url)).map((h) => [h.url, h])).values()];
      const hits = [...listed, ...rawOnly].slice(0, MAX_HITS_PER_QUERY);
      return hits.map((h) => ({ ...h, label: q.label }));
    },
  };
}

/** Exa when its key is set (the swamp workflow's engine), else Claude's web search, else none. */
export function pickSearcher(opts: {
  exaKey: string | null;
  claude: Anthropic | null;
}): Searcher | null {
  if (opts.exaKey) return exaSearcher(opts.exaKey);
  if (opts.claude) return claudeSearcher(opts.claude);
  return null;
}
