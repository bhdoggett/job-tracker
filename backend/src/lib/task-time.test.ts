import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { setupTestDb } from "./backup/test-db";
import { projects, tasks, timeEntries, timeEntryTasks } from "../db/schema/index";
import { addTaskToEntry, taskIdsWithTime } from "./task-time";

type Ctx = Awaited<ReturnType<typeof setupTestDb>>;
let ctx: Ctx;

beforeAll(async () => { ctx = await setupTestDb(); });
afterAll(async () => { await ctx.teardown(); });
beforeEach(async () => { await ctx.truncateAll(); });

async function seed() {
  const [p] = await ctx.db.insert(projects).values({ name: "P", clientName: "C", rate: "1" }).returning();
  const [other] = await ctx.db.insert(projects).values({ name: "Q", clientName: "C", rate: "1" }).returning();
  const [logged] = await ctx.db.insert(tasks).values({ projectId: p.id, title: "logged", status: "done" }).returning();
  const [unlogged] = await ctx.db.insert(tasks).values({ projectId: p.id, title: "unlogged", status: "done" }).returning();
  const [elsewhere] = await ctx.db.insert(tasks).values({ projectId: other.id, title: "elsewhere" }).returning();
  const [entry] = await ctx.db.insert(timeEntries).values({ projectId: p.id, durationMin: 90, notes: "work" }).returning();
  await ctx.db.insert(timeEntryTasks).values({ timeEntryId: entry.id, taskId: logged.id });
  return { entry, logged, unlogged, elsewhere };
}

describe("taskIdsWithTime", () => {
  it("returns only tasks that are in a time entry", async () => {
    const { logged, unlogged } = await seed();
    const ids = await taskIdsWithTime(ctx.db);
    expect(ids.has(logged.id)).toBe(true);
    expect(ids.has(unlogged.id)).toBe(false);
  });
});

describe("addTaskToEntry", () => {
  it("adds the task and keeps the entry's hours and other tasks", async () => {
    const { entry, logged, unlogged } = await seed();
    expect(await addTaskToEntry(ctx.db, entry.id, unlogged.id)).toBe("added");
    const links = await ctx.db.select().from(timeEntryTasks);
    expect(links.map((l) => l.taskId).sort()).toEqual([logged.id, unlogged.id].sort());
    const [after] = await ctx.db.select().from(timeEntries);
    expect(after.durationMin).toBe(90);
  });

  it("is a no-op when the task is already in the entry", async () => {
    const { entry, logged } = await seed();
    expect(await addTaskToEntry(ctx.db, entry.id, logged.id)).toBe("added");
    expect(await ctx.db.select().from(timeEntryTasks)).toHaveLength(1);
  });

  it("refuses a task from another project, and missing rows", async () => {
    const { entry, elsewhere, unlogged } = await seed();
    expect(await addTaskToEntry(ctx.db, entry.id, elsewhere.id)).toBe("other-project");
    expect(await addTaskToEntry(ctx.db, entry.id + 999, unlogged.id)).toBe("entry-not-found");
    expect(await addTaskToEntry(ctx.db, entry.id, unlogged.id + 999)).toBe("task-not-found");
  });
});
