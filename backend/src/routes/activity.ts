import { Hono } from "hono";
import { db } from "../db/client";
import { isRealDate } from "../lib/agent-tasks";
import { loadActivity } from "../lib/activity";
import { getHostClients } from "../lib/hosts/index";

export const activityRouter = new Hono();

/** The user's commits and PR events for one local day, from linked repos. */
activityRouter.get("/", async (c) => {
  const date = c.req.query("date");
  if (!date || !isRealDate(date)) return c.json({ error: "date must be a real date in YYYY-MM-DD format" }, 400);
  return c.json(await loadActivity(db, getHostClients(), date));
});
