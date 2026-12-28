import { Hono } from "hono";
import { desc, eq } from "drizzle-orm";
import * as z from "zod";
import { db } from "../db/client";
import { opportunities, opportunityRuns, opportunitySettings } from "../db/schema/index";
import { parseId, rowOrNotFound } from "../utils/route-helpers";
import { addListing, finderStatus, liveDeps } from "../lib/opportunities/index";
import { getSettings, isRunning, startRun } from "../lib/opportunities/run";
import { DEFAULT_SWAMP_WORKFLOW, readSwampWorkflow } from "../lib/opportunities/swamp-import";

/** The opportunity finder: listings found by web search, checked live and scored by Claude. */
export const opportunitiesRouter = new Hono();

const QuerySchema = z.object({
  label: z.string().trim().min(1).max(60),
  query: z.string().trim().min(3).max(500),
  includeDomains: z.array(z.string().trim().min(1)).max(20).optional(),
});

const SettingsSchema = z.object({
  queries: z.array(QuerySchema).max(20),
  candidate: z.string().max(8000),
  priorities: z.string().max(8000),
  location: z.string().max(300),
  maxAgeDays: z.number().int().min(1).max(365),
  autoRunDays: z.number().int().min(0).max(60),
});

const StatusSchema = z.object({ status: z.enum(["new", "saved", "applied", "dismissed"]) });
const AddSchema = z.object({ url: z.string().url(), title: z.string().max(300).optional() });
const RunSchema = z.object({ mode: z.enum(["search", "recheck", "rescore"]).default("search") });

async function lastRun() {
  const [run] = await db.select().from(opportunityRuns).orderBy(desc(opportunityRuns.startedAt)).limit(1);
  return run ?? null;
}

/** Everything the dashboard needs in one call. */
opportunitiesRouter.get("/", async (c) => {
  const rows = await db.select().from(opportunities).orderBy(desc(opportunities.firstSeenAt));
  return c.json({ opportunities: rows, status: finderStatus(), lastRun: await lastRun(), running: isRunning() });
});

opportunitiesRouter.get("/runs", async (c) => {
  const runs = await db.select().from(opportunityRuns).orderBy(desc(opportunityRuns.startedAt)).limit(20);
  return c.json(runs);
});

/** Start a run in the background. 409 while one is going. */
opportunitiesRouter.post("/runs", async (c) => {
  const parsed = RunSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "mode must be search, recheck or rescore" }, 400);
  const trigger = parsed.data.mode === "search" ? "manual" : parsed.data.mode;
  const id = await startRun(db, liveDeps(), trigger);
  if (id === null) return c.json({ error: "A run is already going." }, 409);
  return c.json({ id }, 202);
});

opportunitiesRouter.post("/", async (c) => {
  const parsed = AddSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "A valid url is required" }, 400);
  return c.json(await addListing(db, parsed.data.url, parsed.data.title), 201);
});

opportunitiesRouter.patch("/:id", async (c) => {
  const parsed = StatusSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "status must be new, saved, applied or dismissed" }, 400);
  const [row] = await db
    .update(opportunities)
    .set({ status: parsed.data.status, statusChangedAt: new Date() })
    .where(eq(opportunities.id, parseId(c)))
    .returning();
  return rowOrNotFound(c, row);
});

opportunitiesRouter.get("/settings", async (c) => c.json(await getSettings(db)));

opportunitiesRouter.put("/settings", async (c) => {
  const parsed = SettingsSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid settings", fields: z.flattenError(parsed.error).fieldErrors }, 400);
  const current = await getSettings(db);
  const [row] = await db
    .update(opportunitySettings)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(opportunitySettings.id, current.id))
    .returning();
  return c.json(row);
});

/**
 * Read the swamp job-search workflow and return its searches and profile, for
 * the settings form to fill in. Saves nothing.
 */
opportunitiesRouter.post("/settings/import-swamp", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { path?: unknown };
  const path = typeof body.path === "string" && body.path.trim() ? body.path.trim() : DEFAULT_SWAMP_WORKFLOW;
  if (!/\.ya?ml$/i.test(path)) return c.json({ error: "path must be a .yaml file" }, 400);
  try {
    return c.json(await readSwampWorkflow(path));
  } catch (err) {
    return c.json({ error: `Could not read ${path}: ${(err as Error).message}` }, 404);
  }
});
