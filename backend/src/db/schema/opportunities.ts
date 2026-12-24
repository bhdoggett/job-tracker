import {
  pgTable,
  serial,
  varchar,
  text,
  integer,
  doublePrecision,
  jsonb,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

/** One saved web search the opportunity finder runs. */
export interface OpportunityQuery {
  label: string;
  query: string;
  includeDomains?: string[];
}

/** The finder's single settings row: what to search for and who is applying. */
export const opportunitySettings = pgTable("opportunity_settings", {
  id: serial("id").primaryKey(),
  queries: jsonb("queries").$type<OpportunityQuery[]>().notNull().default([]),
  /** Who is applying, in plain words. Given to Claude for the resume-fit question. */
  candidate: text("candidate").notNull().default(""),
  /** The user's values in their own words. Given to Claude for the values questions. */
  priorities: text("priorities").notNull().default(""),
  /** Where the user lives or wants to work, for the location question. */
  location: text("location").notNull().default(""),
  /** A listing posted longer ago than this is not treated as open. */
  maxAgeDays: integer("max_age_days").notNull().default(60),
  /** Search again automatically when the last search is this many days old. 0 turns it off. */
  autoRunDays: integer("auto_run_days").notNull().default(7),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type OpportunityVerdict = "open" | "closed" | "unverified";
export type OpportunityFit = "strong" | "possible" | "rejected";
export type OpportunityStatus = "new" | "saved" | "applied" | "dismissed";

/** A job listing found by a search, checked live and scored. */
export const opportunities = pgTable(
  "opportunities",
  {
    id: serial("id").primaryKey(),
    /** First 16 hex chars of the URL's SHA-256, so the same listing is found again. */
    urlKey: varchar("url_key", { length: 16 }).notNull(),
    url: text("url").notNull(),
    title: text("title").notNull(),
    employer: text("employer"),
    /** Page text (or search snippet when the page is blocked), cut short. */
    excerpt: text("excerpt").notNull().default(""),
    /** Labels of the searches that found it. */
    sources: jsonb("sources").$type<string[]>().notNull().default([]),
    /** Other URLs that turned out to be the same posting. */
    duplicates: jsonb("duplicates").$type<string[]>().notNull().default([]),
    verdict: varchar("verdict", { length: 12 }).notNull().$type<OpportunityVerdict>(),
    verdictReason: text("verdict_reason").notNull().default(""),
    httpStatus: integer("http_status"),
    datePosted: text("date_posted"),
    validThrough: text("valid_through"),
    fit: varchar("fit", { length: 10 }).notNull().$type<OpportunityFit>(),
    fitReasons: jsonb("fit_reasons").$type<string[]>().notNull().default([]),
    /** Claude's 0-1 answers to each scoring question, by question id. */
    answers: jsonb("answers").$type<Record<string, number>>(),
    /** One line from Claude on why it fits or not. */
    summary: text("summary"),
    score: doublePrecision("score"),
    /** Why the listing fails a hard requirement, which no score makes up for. */
    gate: text("gate"),
    scoredAt: timestamp("scored_at", { withTimezone: true }),
    status: varchar("status", { length: 12 }).notNull().default("new").$type<OpportunityStatus>(),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ urlKey: unique("opportunities_url_key").on(t.urlKey) })
);

/** manual/schedule: search + check + score. recheck: check known listings + score. rescore: score only. */
export type OpportunityRunTrigger = "manual" | "schedule" | "recheck" | "rescore";

export type OpportunityRunState = "running" | "succeeded" | "failed";

/** One run of the finder: search, live check, score. */
export const opportunityRuns = pgTable("opportunity_runs", {
  id: serial("id").primaryKey(),
  trigger: varchar("trigger", { length: 12 }).notNull().$type<OpportunityRunTrigger>(),
  state: varchar("state", { length: 12 }).notNull().default("running").$type<OpportunityRunState>(),
  provider: varchar("provider", { length: 20 }),
  found: integer("found").notNull().default(0),
  added: integer("added").notNull().default(0),
  open: integer("open").notNull().default(0),
  closed: integer("closed").notNull().default(0),
  unverified: integer("unverified").notNull().default(0),
  scored: integer("scored").notNull().default(0),
  log: jsonb("log").$type<string[]>().notNull().default([]),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});
