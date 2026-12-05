import { Hono } from "hono";
import { and, asc, desc, eq, gte, isNull, lt, ne, or } from "drizzle-orm";
import { getTableColumns } from "drizzle-orm";
import { db } from "../db/client";
import { invoices, projects, tasks, timeEntries } from "../db/schema/index";
import { addDays, bucketWeek, classifyDue, mondayOf } from "../lib/today";
import { isRealDate } from "../lib/agent-tasks";
import { todayPrData } from "../lib/pr-queries";

/** Aggregate data for the Today screen: due tasks, the week's hours, and invoices needing attention. */
export const todayRouter = new Hono();

/** Server-local calendar date as YYYY-MM-DD. */
function localToday(): string {
  return new Date().toLocaleDateString("en-CA");
}

todayRouter.get("/", async (c) => {
  const today = localToday();
  const weekParam = c.req.query("weekStart");
  if (weekParam !== undefined && !isRealDate(weekParam)) {
    return c.json({ error: "weekStart must be a real date in YYYY-MM-DD format" }, 400);
  }
  const weekStart = mondayOf(weekParam ?? today);

  // Open tasks: business tasks (no project) or tasks on active projects.
  const openTasks = await db
    .select({ ...getTableColumns(tasks), projectName: projects.name })
    .from(tasks)
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .where(
      and(ne(tasks.status, "done"), or(isNull(tasks.projectId), eq(projects.status, "active")))
    )
    .orderBy(asc(tasks.title));

  const weekEntries = await db
    .select({ startedAt: timeEntries.startedAt, durationMin: timeEntries.durationMin })
    .from(timeEntries)
    .where(
      and(
        gte(timeEntries.startedAt, new Date(`${weekStart}T00:00:00Z`)),
        lt(timeEntries.startedAt, new Date(`${addDays(weekStart, 7)}T00:00:00Z`))
      )
    );

  const invoiceRows = await db
    .select({ ...getTableColumns(invoices), projectName: projects.name })
    .from(invoices)
    .innerJoin(projects, eq(invoices.projectId, projects.id))
    .where(or(eq(invoices.status, "draft"), eq(invoices.status, "sent")))
    .orderBy(asc(invoices.issuedDate));

  const [last] = await db
    .select({ projectId: timeEntries.projectId, status: projects.status })
    .from(timeEntries)
    .innerJoin(projects, eq(timeEntries.projectId, projects.id))
    .orderBy(desc(timeEntries.createdAt))
    .limit(1);

  // PR data must never break Today: on failure, show none.
  const prData = await todayPrData(db, new Date()).catch((err) => {
    console.error("Today PR data failed:", err);
    return { unlinkedPrs: [], mergedOpenTasks: [] };
  });

  return c.json({
    today,
    weekStart,
    ...prData,
    due: classifyDue(openTasks, today),
    undated: openTasks.filter((t) => t.dueDate === null),
    week: bucketWeek(weekEntries, weekStart),
    invoices: {
      drafts: invoiceRows.filter((i) => i.status === "draft").reverse(),
      unpaid: invoiceRows.filter((i) => i.status === "sent"),
    },
    lastProjectId: last && last.status === "active" ? last.projectId : null,
  });
});
