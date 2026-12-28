import { createHash } from "node:crypto";
import type { OpportunityVerdict } from "../../db/schema/opportunities";

// Ported from the swamp job-search workflow's job_verify.ts: fetch each listing
// now and only call it open on positive evidence.

export const MAX_EXCERPT_CHARS = 6000;
const USER_AGENT = "Mozilla/5.0 (compatible; jobz-opportunities/1.0)";

const CLOSED_PHRASES = [
  /no longer (available|accepting|open)/i,
  /(isn['’]t|not) accepting applications/i,
  /this job (has )?(closed|expired)/i,
  /job expired on/i,
  /(position|role|job) has been filled/i,
  /(listing|posting) has expired/i,
];

export function closurePhrase(text: string): string | undefined {
  return CLOSED_PHRASES.map((p) => text.match(p)?.[0]).find(Boolean);
}

/** Page text a reader sees: scripts, styles and tags removed. */
export function visibleText(html: string): string {
  return html
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Doc = Record<string, unknown>;

/** The first schema.org JobPosting in the page's JSON-LD, if any. */
export function jobPosting(html: string): Doc | null {
  const blocks = html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, json] of blocks) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      continue;
    }
    const nodes = Array.isArray(parsed) ? parsed : [(parsed as Doc)?.["@graph"] ?? parsed].flat();
    for (const node of nodes as Doc[]) {
      const type = node?.["@type"];
      if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"))) return node;
    }
  }
  return null;
}

export interface Classified {
  verdict: OpportunityVerdict;
  reason: string;
  datePosted: string | null;
  validThrough: string | null;
}

/**
 * Decide whether a fetched listing is open. A listing is only open on positive
 * evidence: anything that can't be proven open is closed or unverified.
 */
export function classify(status: number | null, html: string, now: Date, maxAgeDays: number): Classified {
  const posting = jobPosting(html);
  const datePosted = posting?.datePosted ? String(posting.datePosted) : null;
  const validThrough = posting?.validThrough ? String(posting.validThrough) : null;
  const dates = { datePosted, validThrough };

  if (status === null) return { verdict: "unverified", reason: "fetch failed", ...dates };
  if (status === 404 || status === 410) return { verdict: "closed", reason: `HTTP ${status}`, ...dates };
  if (status < 200 || status >= 300) return { verdict: "unverified", reason: `HTTP ${status}`, ...dates };

  const phrase = closurePhrase(visibleText(html));
  if (phrase) return { verdict: "closed", reason: `page says "${phrase}"`, ...dates };

  const expires = validThrough ? new Date(validThrough).getTime() : NaN;
  if (expires < now.getTime()) return { verdict: "closed", reason: "validThrough has passed", ...dates };

  const posted = datePosted ? new Date(datePosted).getTime() : NaN;
  if (Number.isNaN(posted)) return { verdict: "unverified", reason: "no posting date", ...dates };
  const ageDays = (now.getTime() - posted) / 86_400_000;
  if (ageDays > maxAgeDays) {
    return { verdict: "unverified", reason: `posted ${Math.floor(ageDays)} days ago`, ...dates };
  }
  return { verdict: "open", reason: `posted ${Math.max(0, Math.floor(ageDays))} days ago`, ...dates };
}

/** Title with site names and punctuation removed, so reposts compare equal. */
export function titleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s+[|–—-]\s+(careers?|jobs?|career page)\b.*$/, "")
    // Mirror sites append their own domain or a location: "Dev | remotenex.us", "Dev · the United States".
    .replace(/\s+[|–—-]\s+[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/, "")
    .replace(/\s+·\s+.*$/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Stable short id for a listing URL. */
export function urlKey(url: string): string {
  return createHash("sha256").update(url).digest("hex").slice(0, 16);
}

/** A search hit to check. `text` is the search engine's copy, used when the page is blocked. */
export interface Candidate {
  url: string;
  title: string;
  text?: string;
  label: string;
}

export interface Checked extends Classified {
  url: string;
  title: string;
  employer: string | null;
  excerpt: string;
  status: number | null;
}

export type Fetcher = (url: string, timeoutMs: number) => Promise<{ status: number; html: string }>;

export const defaultFetcher: Fetcher = async (url, timeoutMs) => {
  const res = await fetch(url, {
    headers: { Accept: "text/html", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "follow",
  });
  // Cap the body: a listing never needs more than this, and some pages are huge.
  const html = (await res.text()).slice(0, 2_000_000);
  return { status: res.status, html };
};

/** Fetch one listing now and classify it. */
export async function checkListing(
  candidate: Candidate,
  opts: { now: Date; maxAgeDays: number; timeoutMs?: number; fetcher?: Fetcher }
): Promise<Checked> {
  const fetcher = opts.fetcher ?? defaultFetcher;
  let status: number | null = null;
  let html = "";
  try {
    ({ status, html } = await fetcher(candidate.url, opts.timeoutMs ?? 20_000));
  } catch {
    status = null;
  }
  // Blocked pages have no body, so judge from the search copy instead.
  const fetched = status !== null && status >= 200 && status < 300;
  // Script-built pages such as Workday show little text, but their posting
  // data carries the full description.
  const posting = fetched ? jobPosting(html) : null;
  const text = fetched
    ? [visibleText(String(posting?.description ?? "")), visibleText(html)].join(" ").trim()
    : (candidate.text ?? "");
  const org = posting?.hiringOrganization as Doc | undefined;
  const employer = org?.name ? String(org.name) : null;
  const title =
    candidate.title || [posting?.title, employer].filter(Boolean).join(" at ") || candidate.url;
  const result = classify(status, html, opts.now, opts.maxAgeDays);
  // A blocked page can't be read now, but a cached closure notice still counts.
  const cachedClosure = fetched ? undefined : closurePhrase(text);
  if (result.verdict === "unverified" && cachedClosure) {
    result.verdict = "closed";
    result.reason = `search copy says "${cachedClosure}"`;
  }
  return {
    url: candidate.url,
    title,
    employer,
    excerpt: text.slice(0, MAX_EXCERPT_CHARS),
    status,
    ...result,
  };
}

/** Run `fn` over `items` with at most `limit` in flight, keeping order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}
