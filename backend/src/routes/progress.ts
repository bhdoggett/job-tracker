import { Hono } from "hono";
import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as z from "zod";
import { PROGRESS_LOG_KINDS, type ProgressLogKind } from "@job-tracker/shared";
import * as schema from "../db/schema/index";
import { monthlyReports, progressLogs, projects } from "../db/schema/index";
import { toMonthlyReport, type GenerateDeps } from "../lib/progress-report/generate";
import { monthRange, previousMonth } from "../lib/progress-report/months";
import { generateOnce } from "../lib/progress-report/schedule";

type Db = PostgresJsDatabase<typeof schema>;

const SYNC_WINDOW_MS = 60 * 86_400_000;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])-01$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const positiveId = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function createProgressReportsRouter(db: Db, deps: () => GenerateDeps) {
  const router = new Hono();

  router.get("/", async (c) => {
    const projectId = positiveId(c.req.query("projectId"));
    if (!projectId) return c.json({ error: "projectId is required" }, 400);
    const rows = await db.select().from(monthlyReports).where(eq(monthlyReports.projectId, projectId)).orderBy(asc(monthlyReports.month));
    return c.json(rows.map(toMonthlyReport));
  });

  /** Builds (or rebuilds) one month. Defaults to last month. */
  router.post("/generate", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const projectId = positiveId(body?.projectId);
    if (!projectId) return c.json({ error: "projectId is required" }, 400);
    const d = deps();
    const now = d.now ?? new Date();
    const month: string = body?.month ?? previousMonth(now);
    if (typeof month !== "string" || !MONTH.test(month)) return c.json({ error: "month must look like 2026-12-01" }, 400);
    const { start } = monthRange(month);
    if (start > now) return c.json({ error: "That month has not started" }, 400);
    // Last month is always allowed: on the 31st its first day is already past 60 days.
    if (month !== previousMonth(now) && now.getTime() - start.getTime() > SYNC_WINDOW_MS) {
      return c.json({ error: "Too far back: PR data only covers the last 60 days" }, 400);
    }
    const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
    if (!project) return c.json({ error: "Not found" }, 404);
    if (!project.progressReport) return c.json({ error: "Progress reports are off for this project" }, 400);
    return c.json(await generateOnce(db, projectId, month, d));
  });

  return router;
}

const logBody = z.object({
  projectId: z.number().int().positive(),
  kind: z.enum(PROGRESS_LOG_KINDS as [ProgressLogKind, ...ProgressLogKind[]]),
  loggedOn: z.string().regex(DAY),
  note: z.string().trim().max(2000).nullish(),
  url: z.string().trim().max(2000).nullish(),
});

export function createProgressLogsRouter(db: Db) {
  const router = new Hono();

  router.get("/", async (c) => {
    const projectId = positiveId(c.req.query("projectId"));
    if (!projectId) return c.json({ error: "projectId is required" }, 400);
    const from = c.req.query("from");
    const to = c.req.query("to");
    const rows = await db.select().from(progressLogs).where(and(
      eq(progressLogs.projectId, projectId),
      from && DAY.test(from) ? gte(progressLogs.loggedOn, from) : undefined,
      to && DAY.test(to) ? lte(progressLogs.loggedOn, to) : undefined,
    )).orderBy(desc(progressLogs.loggedOn), desc(progressLogs.id));
    return c.json(rows);
  });

  router.post("/", async (c) => {
    const parsed = logBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Invalid log entry" }, 400);
    const { note, url, ...rest } = parsed.data;
    const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, rest.projectId));
    if (!project) return c.json({ error: "Not found" }, 404);
    const [row] = await db.insert(progressLogs).values({ ...rest, note: note || null, url: url || null }).returning();
    return c.json(row, 201);
  });

  router.delete("/:id", async (c) => {
    const id = positiveId(c.req.param("id"));
    if (!id) return c.json({ error: "Not found" }, 404);
    await db.delete(progressLogs).where(eq(progressLogs.id, id));
    return c.json({ success: true });
  });

  return router;
}
