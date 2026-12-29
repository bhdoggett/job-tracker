import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { GitHost, MonthlyReport } from "@job-tracker/shared";
import * as schema from "../../db/schema/index";
import { monthlyReports, projects } from "../../db/schema/index";
import { generateReport, type GenerateDeps } from "./generate";
import { monthRange, previousMonth } from "./months";

type Db = PostgresJsDatabase<typeof schema>;
type Run = typeof generateReport;

/**
 * Build when there is no report, only the seed baseline, or one generated before the month ended.
 * A complete report with a themes error is left for a person to retry, so tokens never burn in a loop.
 */
export function needsBuild(row: Pick<MonthlyReport, "source" | "generatedAt"> | null, month: string): boolean {
  if (!row || row.source === "seed") return true;
  return new Date(row.generatedAt) < monthRange(month).end;
}

const running = new Map<string, Promise<MonthlyReport>>();

/** Concurrent calls for the same project and month share one run. */
export function generateOnce(db: Db, projectId: number, month: string, deps: GenerateDeps, run: Run = generateReport): Promise<MonthlyReport> {
  const key = `${projectId}:${month}`;
  let p = running.get(key);
  if (!p) {
    p = run(db, projectId, month, deps).finally(() => running.delete(key));
    running.set(key, p);
  }
  return p;
}

let inFlight: Promise<number> | null = null;
/** project:month keys the scheduler already tried in this process. A restart or "Generate now" retries. */
const attempted = new Set<string>();

export interface ScheduleDeps extends GenerateDeps {
  /** Hosts whose PR sync failed this tick: their projects wait, so a report is never built on stale PRs. */
  failedHosts?: Set<GitHost>;
}

/**
 * Builds last month's report for each active, opted-in project that needs one. Returns how many were built.
 * Each project is tried at most once per process, so an error never spends tokens every tick.
 */
export function ensureMonthlyReports(db: Db, deps: ScheduleDeps, run: Run = generateReport): Promise<number> {
  inFlight ??= (async () => {
    try {
      const month = previousMonth(deps.now ?? new Date());
      const opted = await db.select({ id: projects.id, repoHosts: projects.repoHosts }).from(projects)
        .where(and(eq(projects.progressReport, true), eq(projects.status, "active")));
      let built = 0;
      for (const { id, repoHosts } of opted) {
        const key = `${id}:${month}`;
        if (attempted.has(key)) continue;
        if (Object.values(repoHosts ?? {}).some((h) => deps.failedHosts?.has(h))) continue;
        const [row] = await db.select().from(monthlyReports)
          .where(and(eq(monthlyReports.projectId, id), eq(monthlyReports.month, month)));
        if (!needsBuild(row ? { source: row.source, generatedAt: row.generatedAt.toISOString() } : null, month)) continue;
        attempted.add(key);
        try {
          await generateOnce(db, id, month, deps, run);
          built++;
        } catch (err) {
          console.error(`Progress report for project ${id} (${month}) failed:`, err);
        }
      }
      return built;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
