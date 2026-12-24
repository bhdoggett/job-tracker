import type { OpportunityFit } from "../../db/schema/opportunities";

// Ported from the swamp job-search workflow's job_fit.ts. These rules are a
// cheap first pass that runs on every listing; Claude's scoring (score.ts)
// makes the finer judgment on whatever survives.

const SOFTWARE_TITLE =
  /software|developer|programmer|engineer|full.?stack|front.?end|back.?end|web|design/i;

/** Each rule rejects a listing whose title matches it. */
const TITLE_REJECTIONS: [RegExp, string][] = [
  [/\b(senior|sr|staff|principal|lead|manager|director|head of|architect)\b/i, "too senior"],
  [/\bintern(ship)?\b/i, "internship"],
  [/\bvolunteer\b/i, "volunteer role"],
  [/\bpart.?time\b/i, "part time"],
  [
    /\b(content|social media|communications|support|analyst|data engineer|quality assurance)\b/i,
    "not a software engineering role",
  ],
  [/\bjobs -|\bjob board\b|\bjobs$/i, "job board page, not a listing"],
  [/\b(meta|facebook|instagram|tiktok|snap|doubleclick)\b/i, "conflicts with your values"],
];

/** Each rule rejects a listing whose title or text matches it. */
const TEXT_REJECTIONS: [RegExp, string][] = [
  [
    /\b(ts\/sci|ts-sci|top secret|dod secret|security clearance|clearance required|polygraph|defense contractor)\b/i,
    "defense or security clearance work",
  ],
  [
    /\b(ad.?tech|advertising platform|programmatic advertising|real.time bidding|affiliate marketing|sports betting|online casino|payday loans?|debt collection)\b/i,
    "conflicts with your values",
  ],
];

const EXPERIENCE = /(\d{1,2})\s*(?:\+|or more|(?:-|–|to)\s*\d{1,2})?\s*years?[^.\n]{0,30}experience/i;

const JUNIOR = /\b(junior|jr|entry.level|early.career|new grad|associate|engineer i|developer i)\b/i;

const REMOTE = /\b(remote|work from home)\b/i;

const PURPOSE_TERMS = [
  "nonprofit",
  "non-profit",
  "low-income",
  "poverty",
  "underserved",
  "public benefit",
  "social impact",
  "social good",
  "public service",
  "legal aid",
  "access to justice",
  "food security",
  "affordable housing",
  "homelessness",
  "public health",
  "save lives",
];

/** "Springfield, Virginia; Washington DC" -> ["springfield", "virginia", "washington dc"] */
export function placeTerms(location: string): string[] {
  return location
    .split(/[,;\n]+/)
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length >= 2 && !/^(united states|usa|us)$/.test(p));
}

/**
 * Judge a listing against the brief: junior software work, remote or near the
 * user's location, with a public purpose and no conflict with stated values.
 */
export function assessFit(
  title: string,
  text: string,
  location = ""
): { fit: OpportunityFit; reasons: string[] } {
  const rejections = [
    ...(SOFTWARE_TITLE.test(title) ? [] : ["not a software engineering role"]),
    ...TITLE_REJECTIONS.filter(([rule]) => rule.test(title)).map(([, r]) => r),
    ...TEXT_REJECTIONS.filter(([rule]) => rule.test(`${title} ${text}`)).map(([, r]) => r),
  ];
  const years = Number(text.match(EXPERIENCE)?.[1] ?? 0);
  if (years >= 3) rejections.push(`asks for ${years}+ years`);
  if (rejections.length > 0) {
    return { fit: "rejected", reasons: [...new Set(rejections)] };
  }

  const lower = `${title} ${text}`.toLowerCase();
  const purpose = PURPOSE_TERMS.filter((term) => lower.includes(term));
  const junior = JUNIOR.test(title) || JUNIOR.test(text);
  const located = REMOTE.test(lower) || placeTerms(location).some((p) => lower.includes(p));

  const reasons = [
    ...(purpose.length > 0 ? [`purpose: ${purpose.join(", ")}`] : []),
    junior ? "junior level" : "level unclear",
    located ? "remote or nearby" : "location unclear",
  ];
  const strong = purpose.length >= 2 && junior && located;
  return { fit: strong ? "strong" : "possible", reasons };
}
