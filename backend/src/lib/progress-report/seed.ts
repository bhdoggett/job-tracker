import { and, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { z } from "zod";
import { THEME_KEYS, type ReportMetrics, type ReportThemes } from "@job-tracker/shared";
import * as schema from "../../db/schema/index";
import { monthlyReports, progressLogs, projects, timeEntries } from "../../db/schema/index";
import { gitStats, type GitRunner } from "./git-stats";
import { hoursFrom, logMetrics } from "./metrics";
import { monthRange } from "./months";
import { buildSummary } from "./summary";

type Db = PostgresJsDatabase<typeof schema>;

const MONTH = z.string().regex(/^\d{4}-\d{2}-01$/);
const share = z.number().min(0).max(1);

const baselineSchema = z.object({
  /** One row per month, numbers counted by hand before reports were generated. */
  months: z.array(z.object({
    month: MONTH,
    prsOpened: z.number().int().min(0),
    reviewerComments: z.number().int().min(0),
    commentsPerPr: z.number().min(0),
    testShare: share,
    claudeTaggedShare: share,
  })),
  /**
   * Theme counts per two-month period, stored on the period's first month. A missing key means the
   * period did not count that theme.
   */
  periodThemes: z.array(z.object({
    month: MONTH,
    counts: z.partialRecord(z.enum(THEME_KEYS), z.number().int().min(0)),
  })),
});

export type Baseline = z.infer<typeof baselineSchema>;

/** Validates a baseline file's contents. The file is personal and stays out of git. */
export function parseBaseline(json: unknown): Baseline {
  const res = baselineSchema.safeParse(json);
  if (!res.success) throw new Error(`Invalid baseline file: ${z.prettifyError(res.error)}`);
  return res.data;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Writes the baseline as seed rows. Idempotent; never touches an existing row. */
export async function seedBaseline(
  db: Db,
  projectId: number,
  baseline: Baseline,
  deps: { git?: GitRunner } = {}
): Promise<{ inserted: number; skipped: number }> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) throw new Error(`Project ${projectId} not found`);
  let inserted = 0;
  let skipped = 0;

  for (const seed of baseline.months) {
    const [existing] = await db.select({ id: monthlyReports.id }).from(monthlyReports)
      .where(and(eq(monthlyReports.projectId, projectId), eq(monthlyReports.month, seed.month)));
    if (existing) { skipped++; continue; }

    const range = monthRange(seed.month);
    const repoCount = Object.keys(project.repoPaths).length;
    const git = await gitStats(project.repoPaths, range, deps.git);
    const gitFailed = repoCount === 0 || git.skippedRepos.length === repoCount;
    const entries = await db.select().from(timeEntries).where(and(
      eq(timeEntries.projectId, projectId),
      sql`coalesce(${timeEntries.startedAt}, ${timeEntries.createdAt}) >= ${range.start.toISOString()}`,
      sql`coalesce(${timeEntries.startedAt}, ${timeEntries.createdAt}) < ${range.end.toISOString()}`,
    ));
    const logs = await db.select().from(progressLogs).where(and(
      eq(progressLogs.projectId, projectId),
      sql`${progressLogs.loggedOn} >= ${ymd(range.start)}`,
      sql`${progressLogs.loggedOn} < ${ymd(range.end)}`,
    ));

    const metrics: ReportMetrics = {
      prsOpened: seed.prsOpened,
      prsMerged: null,
      prsDeclined: null,
      reviewerComments: seed.reviewerComments,
      commentsPerPr: seed.commentsPerPr,
      topPr: null,
      prsOver15Comments: null,
      myReplies: null,
      claudeTaggedShare: seed.claudeTaggedShare,
      linesAdded: gitFailed ? null : git.linesAdded,
      testLinesAdded: gitFailed ? null : git.testLinesAdded,
      testShare: gitFailed ? seed.testShare : git.testShare,
      hours: hoursFrom(entries),
      ...logMetrics(logs),
      unfetchedPrs: null,
      skippedRepos: git.skippedRepos,
    };
    const period = baseline.periodThemes.find((p) => p.month === seed.month);
    const themes: ReportThemes | null = period
      ? { basis: "period", model: null, counts: period.counts, quotes: [], aiInventionFlags: [], selfReviewAsks: [], goalsNote: "" }
      : null;

    await db.insert(monthlyReports).values({
      projectId,
      month: seed.month,
      source: "seed",
      metrics,
      themes,
      summaryMd: buildSummary(seed.month, metrics, themes, null),
    });
    inserted++;
  }
  return { inserted, skipped };
}
