import { and, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { MonthlyReport, ReportMetrics, ReportNarrative } from "@job-tracker/shared";
import * as schema from "../../db/schema/index";
import { monthlyReports, progressLogs, projects, pullRequests, timeEntries } from "../../db/schema/index";
import type { HostClients } from "../hosts/index";
import { gitStats, type GitRunner } from "./git-stats";
import { hoursFrom, isReviewerComment, logMetrics, prMetrics, type PrWithComments } from "./metrics";
import { monthRange } from "./months";
import { buildSummary } from "./summary";
import { buildThemes, type ThemeInput, type ThemesClient } from "./themes";
import { checkGoals, DEFAULT_GOALS } from "./goals";

const HISTORY_MONTHS = 3;

type Db = PostgresJsDatabase<typeof schema>;

export interface GenerateDeps {
  clients: HostClients;
  themesClient: ThemesClient | null;
  git?: GitRunner;
  now?: Date;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function toMonthlyReport(row: typeof monthlyReports.$inferSelect): MonthlyReport {
  return { ...row, generatedAt: row.generatedAt.toISOString() };
}

/** Builds and upserts one project's report for a month. Numbers are always saved; themes may be missing. */
export async function generateReport(db: Db, projectId: number, month: string, deps: GenerateDeps): Promise<MonthlyReport> {
  const range = monthRange(month);
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) throw new Error(`Project ${projectId} not found`);

  const prRows = project.repos.length === 0 ? [] : await db.select().from(pullRequests).where(and(
    eq(pullRequests.authorIsMe, true),
    inArray(pullRequests.repo, project.repos),
    or(
      and(gte(pullRequests.createdAtHost, range.start), lt(pullRequests.createdAtHost, range.end)),
      and(gte(pullRequests.closedAt, range.start), lt(pullRequests.closedAt, range.end)),
    ),
  ));

  // Comments are fetched only for the cohort (PRs opened this month) and never stored.
  const prs: PrWithComments[] = [];
  for (const pr of prRows) {
    const inCohort = pr.createdAtHost >= range.start && pr.createdAtHost < range.end;
    if (!inCohort) { prs.push({ pr, comments: [] }); continue; }
    const client = deps.clients[pr.host];
    try {
      prs.push({ pr, comments: client ? await client.listPullRequestComments(pr.repo, pr.number) : null });
    } catch {
      prs.push({ pr, comments: null });
    }
  }

  const entries = await db.select().from(timeEntries).where(and(
    eq(timeEntries.projectId, projectId),
    sql`coalesce(${timeEntries.startedAt}, ${timeEntries.createdAt}) >= ${range.start.toISOString()}`,
    sql`coalesce(${timeEntries.startedAt}, ${timeEntries.createdAt}) < ${range.end.toISOString()}`,
  ));
  const logs = await db.select().from(progressLogs).where(and(
    eq(progressLogs.projectId, projectId),
    gte(progressLogs.loggedOn, ymd(range.start)),
    lt(progressLogs.loggedOn, ymd(range.end)),
  ));
  const git = await gitStats(project.repoPaths, range, deps.git);

  const metrics: ReportMetrics = {
    ...prMetrics(prs, range),
    linesAdded: git.linesAdded,
    testLinesAdded: git.testLinesAdded,
    testShare: git.testShare,
    hours: hoursFrom(entries),
    ...logMetrics(logs),
    skippedRepos: git.skippedRepos,
  };

  const inputs: ThemeInput[] = prs
    .filter((p) => p.comments && p.pr.createdAtHost >= range.start && p.pr.createdAtHost < range.end)
    .flatMap((p) => p.comments!.filter(isReviewerComment).map((comment) => ({
      comment, pr: { repo: p.pr.repo, number: p.pr.number, url: p.pr.url, title: p.pr.title },
    })));
  // Earlier reports: the trend for concerns, and last month's goals for the retrospective.
  const earlier = await db.select().from(monthlyReports)
    .where(and(eq(monthlyReports.projectId, projectId), lt(monthlyReports.month, month)))
    .orderBy(desc(monthlyReports.month))
    .limit(HISTORY_MONTHS);
  const previous = earlier[0];
  const goals = previous?.narrative?.nextGoals?.length ? previous.narrative.nextGoals : DEFAULT_GOALS;
  const active = inputs.length > 0 || logs.length > 0 || (metrics.prsOpened ?? 0) + (metrics.prsMerged ?? 0) + (metrics.prsDeclined ?? 0) > 0
    || (metrics.hours ?? 0) > 0 || (metrics.linesAdded ?? 0) > 0;

  const { themes, narrative: draft, error } = await buildThemes(inputs, deps.themesClient, {
    month,
    metrics,
    history: [...earlier].reverse().map((r) => ({ month: r.month, metrics: r.metrics, themeCounts: r.themes?.counts ?? null })),
    retrospective: checkGoals(goals, metrics, null),
    active,
  });
  // A failed call must not wipe what an earlier run or the seed baseline stored: keep its
  // themes and write-up (and a seed row stays the baseline) and refresh only the numbers.
  const [existing] = error
    ? await db.select().from(monthlyReports).where(and(eq(monthlyReports.projectId, projectId), eq(monthlyReports.month, month)))
    : [];
  const keptThemes = existing?.themes ?? themes;
  // The stored retrospective is computed by code, with this month's theme counts.
  const retrospective = checkGoals(goals, metrics, keptThemes);
  const base = draft ?? existing?.narrative ?? { summary: "", concerns: [], improvements: [], nextGoals: [], retrospectiveNote: "" };
  const narrative: ReportNarrative = { ...base, retrospective };

  const values = {
    projectId,
    month,
    source: existing?.source === "seed" ? ("seed" as const) : ("generated" as const),
    metrics,
    themes: keptThemes,
    themesError: error,
    narrative,
    summaryMd: buildSummary(month, metrics, keptThemes, error, narrative),
    generatedAt: deps.now ?? new Date(),
  };
  const [row] = await db
    .insert(monthlyReports)
    .values(values)
    .onConflictDoUpdate({ target: [monthlyReports.projectId, monthlyReports.month], set: values })
    .returning();
  return toMonthlyReport(row);
}
