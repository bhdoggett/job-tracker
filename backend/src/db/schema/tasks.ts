import {
  pgTable,
  serial,
  integer,
  text,
  varchar,
  date,
  pgEnum,
  timestamp,
} from "drizzle-orm/pg-core";
import { projects } from "./projects";

export const taskStatusEnum = pgEnum("task_status", [
  "todo",
  "in_progress",
  "done",
]);

export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .references(() => projects.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  status: taskStatusEnum("status").notNull().default("todo"),
  dueDate: date("due_date"),
  createdBy: varchar("created_by", { length: 100 }),
  sourceRef: text("source_ref"),
  /** Set once auto-linking from source_ref has run for this task; manual unlinks are then left alone. */
  prAutoLinkedAt: timestamp("pr_auto_linked_at", { withTimezone: true }),
  /** "Keep open" on the merged-PR prompt; the prompt returns only if a PR is linked after this. */
  mergePromptDismissedAt: timestamp("merge_prompt_dismissed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
