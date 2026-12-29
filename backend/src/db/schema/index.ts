export * from "./projects";
export * from "./tasks";
export * from "./time-entries";
export * from "./time-entry-tasks";
export * from "./invoices";
export * from "./invoice-line-items";
export * from "./invoice-time-entries";
export * from "./profile";
export * from "./expenses";
export * from "./docs";
export * from "./pull-requests";
export * from "./opportunities";
export * from "./progress";

import { relations } from "drizzle-orm";
import { projects } from "./projects";
import { tasks } from "./tasks";
import { timeEntries } from "./time-entries";
import { timeEntryTasks } from "./time-entry-tasks";
import { invoices } from "./invoices";
import { invoiceLineItems } from "./invoice-line-items";
import { invoiceTimeEntries } from "./invoice-time-entries";
import { expenses } from "./expenses";
import { docs } from "./docs";
import { pullRequests, taskPullRequests } from "./pull-requests";
import { monthlyReports, progressLogs } from "./progress";

export const projectRelations = relations(projects, ({ many }) => ({
  tasks: many(tasks),
  timeEntries: many(timeEntries),
  invoices: many(invoices),
  expenses: many(expenses),
  docs: many(docs),
}));

export const docRelations = relations(docs, ({ one }) => ({
  project: one(projects, { fields: [docs.projectId], references: [projects.id] }),
}));

export const expenseRelations = relations(expenses, ({ one }) => ({
  project: one(projects, { fields: [expenses.projectId], references: [projects.id] }),
}));

export const taskRelations = relations(tasks, ({ one, many }) => ({
  project: one(projects, {
    fields: [tasks.projectId],
    references: [projects.id],
  }),
  timeEntries: many(timeEntries),
  timeEntryTasks: many(timeEntryTasks),
}));

export const timeEntryRelations = relations(timeEntries, ({ one, many }) => ({
  project: one(projects, {
    fields: [timeEntries.projectId],
    references: [projects.id],
  }),
  task: one(tasks, { fields: [timeEntries.taskId], references: [tasks.id] }),
  timeEntryTasks: many(timeEntryTasks),
}));

export const timeEntryTaskRelations = relations(timeEntryTasks, ({ one }) => ({
  timeEntry: one(timeEntries, {
    fields: [timeEntryTasks.timeEntryId],
    references: [timeEntries.id],
  }),
  task: one(tasks, {
    fields: [timeEntryTasks.taskId],
    references: [tasks.id],
  }),
}));

export const invoiceRelations = relations(invoices, ({ one, many }) => ({
  project: one(projects, {
    fields: [invoices.projectId],
    references: [projects.id],
  }),
  lineItems: many(invoiceLineItems),
  invoiceTimeEntries: many(invoiceTimeEntries),
}));

export const invoiceLineItemRelations = relations(
  invoiceLineItems,
  ({ one }) => ({
    invoice: one(invoices, {
      fields: [invoiceLineItems.invoiceId],
      references: [invoices.id],
    }),
    timeEntry: one(timeEntries, {
      fields: [invoiceLineItems.timeEntryId],
      references: [timeEntries.id],
    }),
  })
);

export const invoiceTimeEntryRelations = relations(invoiceTimeEntries, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceTimeEntries.invoiceId],
    references: [invoices.id],
  }),
  timeEntry: one(timeEntries, {
    fields: [invoiceTimeEntries.timeEntryId],
    references: [timeEntries.id],
  }),
}));

export const pullRequestRelations = relations(pullRequests, ({ many }) => ({
  taskPullRequests: many(taskPullRequests),
}));

export const taskPullRequestRelations = relations(taskPullRequests, ({ one }) => ({
  task: one(tasks, { fields: [taskPullRequests.taskId], references: [tasks.id] }),
  pullRequest: one(pullRequests, { fields: [taskPullRequests.pullRequestId], references: [pullRequests.id] }),
}));

export const monthlyReportRelations = relations(monthlyReports, ({ one }) => ({
  project: one(projects, { fields: [monthlyReports.projectId], references: [projects.id] }),
}));

export const progressLogRelations = relations(progressLogs, ({ one }) => ({
  project: one(projects, { fields: [progressLogs.projectId], references: [projects.id] }),
}));
