import { pgTable, serial, varchar, text, integer, boolean, timestamp, unique, primaryKey } from "drizzle-orm/pg-core";
import { tasks } from "./tasks";

/** The user's PRs (authored or approved) synced from GitHub / Bitbucket. */
export const pullRequests = pgTable(
  "pull_requests",
  {
    id: serial("id").primaryKey(),
    host: varchar("host", { length: 20 }).notNull().$type<"github" | "bitbucket">(),
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    state: varchar("state", { length: 20 }).notNull().$type<"open" | "merged" | "declined">(),
    authorIsMe: boolean("author_is_me").notNull().default(false),
    approvedByMe: boolean("approved_by_me").notNull().default(false),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    sourceBranch: text("source_branch"),
    createdAtHost: timestamp("created_at_host", { withTimezone: true }).notNull(),
    updatedAtHost: timestamp("updated_at_host", { withTimezone: true }).notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ hostRepoNumber: unique("pull_requests_host_repo_number").on(t.host, t.repo, t.number) })
);

export const taskPullRequests = pgTable(
  "task_pull_requests",
  {
    taskId: integer("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
    pullRequestId: integer("pull_request_id").notNull().references(() => pullRequests.id, { onDelete: "cascade" }),
    /**
     * work: the task's work is done in this PR (counts as covering the PR; merge offers "mark done").
     * origin: the task was found while working on this PR (agent follow-ups); informational only.
     */
    kind: varchar("kind", { length: 10 }).notNull().default("work").$type<"work" | "origin">(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.taskId, t.pullRequestId] }) })
);
