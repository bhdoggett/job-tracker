import {
  pgTable,
  serial,
  text,
  varchar,
  numeric,
  pgEnum,
  timestamp,
  date,
  boolean,
  integer,
  jsonb,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { GitHost } from "@job-tracker/shared";

export const projectStatusEnum = pgEnum("project_status", [
  "active",
  "completed",
  "archived",
]);
export const rateTypeEnum = pgEnum("rate_type", ["hourly", "fixed"]);

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  clientName: varchar("client_name", { length: 255 }).notNull(),
  description: text("description"),
  notes: text("notes"),
  status: projectStatusEnum("status").notNull().default("active"),
  rateType: rateTypeEnum("rate_type").notNull().default("hourly"),
  rate: numeric("rate", { precision: 10, scale: 2 }).notNull(),
  // A project with no client has no rate and stays out of billing.
  // Its clientName is "" and rate is "0".
  hasClient: boolean("has_client").notNull().default(true),
  startDate: date("start_date").notNull().default(sql`CURRENT_DATE`),
  autoInvoiceEnabled: boolean("auto_invoice_enabled").notNull().default(false),
  autoInvoiceFrequencyDays: integer("auto_invoice_frequency_days")
    .notNull()
    .default(14),
  repos: text("repos").array().notNull().default(sql`'{}'::text[]`),
  repoPaths: jsonb("repo_paths").$type<Record<string, string>>().notNull().default({}),
  /** Host of each linked repo (github | bitbucket), keyed by repo. Missing = unknown. */
  repoHosts: jsonb("repo_hosts").$type<Record<string, GitHost>>().notNull().default({}),
  /** Opted in to the monthly progress report. Off by default: building one calls the Claude API. */
  progressReport: boolean("progress_report").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
