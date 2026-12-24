import { pgTable, serial, integer, varchar, date, jsonb, text, timestamp, unique } from "drizzle-orm/pg-core";
import type { ProgressLogKind, ReportMetrics, ReportNarrative, ReportThemes } from "@job-tracker/shared";
import { projects } from "./projects";

/** One progress report per project and month. Seed rows hold the 2026 baseline. */
export const monthlyReports = pgTable(
  "monthly_reports",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** First day of the month. */
    month: date("month").notNull(),
    source: varchar("source", { length: 10 }).notNull().$type<"seed" | "generated">(),
    metrics: jsonb("metrics").$type<ReportMetrics>().notNull(),
    themes: jsonb("themes").$type<ReportThemes>(),
    themesError: text("themes_error"),
    narrative: jsonb("narrative").$type<ReportNarrative>(),
    summaryMd: text("summary_md").notNull(),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ projectMonth: unique("monthly_reports_project_month").on(t.projectId, t.month) })
);

/** Habits with no API signal, logged by hand. */
export const progressLogs = pgTable("progress_logs", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  kind: varchar("kind", { length: 30 }).notNull().$type<ProgressLogKind>(),
  loggedOn: date("logged_on").notNull(),
  note: text("note"),
  url: text("url"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
