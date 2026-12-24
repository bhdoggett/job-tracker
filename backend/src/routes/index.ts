import type { Hono } from "hono";
import { projectsRouter } from "./projects";
import { tasksRouter } from "./tasks";
import { timeEntriesRouter } from "./time-entries";
import { invoicesRouter } from "./invoices";
import { profileRouter } from "./profile";
import { expensesRouter } from "./expenses";
import { docsRouter } from "./docs";
import { backupRouter } from "./backup";
import { agentRouter } from "./agent";
import { todayRouter } from "./today";
import { integrationsRouter } from "./integrations";
import { pullRequestsRouter } from "./pull-requests";
import { activityRouter } from "./activity";
import { opportunitiesRouter } from "./opportunities";

export function registerRoutes(app: Hono) {
  app.route("/api/projects", projectsRouter);
  app.route("/api/tasks", tasksRouter);
  app.route("/api/time-entries", timeEntriesRouter);
  app.route("/api/invoices", invoicesRouter);
  app.route("/api/profile", profileRouter);
  app.route("/api/expenses", expensesRouter);
  app.route("/api/docs", docsRouter);
  app.route("/api/backup", backupRouter);
  app.route("/api/agent", agentRouter);
  app.route("/api/today", todayRouter);
  app.route("/api/integrations", integrationsRouter);
  app.route("/api/pull-requests", pullRequestsRouter);
  app.route("/api/activity", activityRouter);
  app.route("/api/opportunities", opportunitiesRouter);
}
