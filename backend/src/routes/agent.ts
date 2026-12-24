import { Hono } from "hono";
import type { Context } from "hono";
import { and, arrayContains, asc, eq, inArray } from "drizzle-orm";
import { db } from "../db/client";
import { projects, tasks, timeEntries, timeEntryTasks } from "../db/schema/index";
import { normalizeRepo, parseAgentTask, parseAgentTaskStatus, matchProjectsByName } from "../lib/agent-tasks";
import { parsePrUrl } from "@job-tracker/shared";
import { parseAgentTimeEntry } from "../lib/agent-time";
import { resolveFolderRepo, pickFolderNative } from "../lib/repo-folder";
import { linkTaskToPr } from "../lib/agent-pr";
import { getHostClients } from "../lib/hosts/index";
import { unlinkedPrsForProject } from "../lib/pr-queries";

/**
 * Endpoints for coding agents working in a git repo: list and log tasks, and
 * log time, against the project linked to that repo.
 */
export const agentRouter = new Hono();

async function findProjectsByRepo(repo: string) {
  return db
    .select({ id: projects.id, name: projects.name, clientName: projects.clientName })
    .from(projects)
    .where(arrayContains(projects.repos, [repo]));
}

type ProjectRef = Awaited<ReturnType<typeof findProjectsByRepo>>[number];

async function activeProjects() {
  return db
    .select({ id: projects.id, name: projects.name, clientName: projects.clientName })
    .from(projects)
    .where(eq(projects.status, "active"))
    .orderBy(asc(projects.name));
}

/** Resolves an active project by name, or an error response for 0 or >1 matches. */
async function resolveProjectByName(
  c: Context,
  name: string
): Promise<{ project: ProjectRef } | { response: Response }> {
  const active = await activeProjects();
  const matches = matchProjectsByName(active, name);
  if (matches.length === 0) {
    return {
      response: c.json(
        { error: `No active project named "${name}"`, projects: active.map((p) => p.name) },
        404
      ),
    };
  }
  if (matches.length > 1) {
    return {
      response: c.json({ error: `More than one active project is named "${name}"`, projects: matches }, 409),
    };
  }
  return { project: matches[0] };
}

/** Returns the single matching project, or an error response for 0 or >1 matches. */
async function resolveProject(
  c: Context,
  repo: string
): Promise<{ project: ProjectRef } | { response: Response }> {
  const matches = await findProjectsByRepo(repo);
  if (matches.length === 0) {
    return {
      response: c.json(
        {
          error: `No jobz project is linked to repo ${repo}. Add it under the project's Repos field.`,
        },
        404
      ),
    };
  }
  if (matches.length > 1) {
    return {
      response: c.json(
        { error: `Repo ${repo} is linked to multiple projects`, projects: matches },
        409
      ),
    };
  }
  return { project: matches[0] };
}

agentRouter.post("/tasks", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Body must be JSON", fields: {} }, 400);
  }

  const parsed = parseAgentTask(body);
  if (!parsed.ok) return c.json({ error: "Invalid task", fields: parsed.fields }, 400);
  const input = parsed.value;

  const resolved = input.repo
    ? await resolveProject(c, input.repo)
    : await resolveProjectByName(c, input.project ?? "");
  if ("response" in resolved) return resolved.response;

  const [task] = await db
    .insert(tasks)
    .values({
      projectId: resolved.project.id,
      title: input.title,
      description: input.description,
      status: input.status,
      dueDate: input.dueDate,
      createdBy: input.createdBy,
      sourceRef: input.sourceRef,
    })
    .returning();

  if (!input.prUrl) return c.json({ task, project: resolved.project, pullRequest: null }, 201);
  const link = await linkTaskToPr(db, getHostClients(), task.id, input.prUrl, new Date(), input.prKind);
  return c.json(
    { task, project: resolved.project, pullRequest: link.pullRequest, ...(link.error ? { prError: link.error } : {}) },
    201
  );
});

/**
 * A project's tasks, plus the PRs Today lists as needing a task, so an agent logging time
 * can add tasks for them (with a description) or link them to existing tasks.
 */
async function tasksResponse(c: Context, project: ProjectRef) {
  const rows = await db.select().from(tasks).where(eq(tasks.projectId, project.id)).orderBy(asc(tasks.id));
  const unlinkedPrs = await unlinkedPrsForProject(db, project.id, new Date()).catch(() => []);
  return c.json({ project, tasks: rows, unlinkedPrs });
}

agentRouter.get("/tasks", async (c) => {
  const raw = c.req.query("repo");
  const projectName = c.req.query("project")?.trim();
  if (raw !== undefined && projectName) {
    return c.json({ error: "Send either repo or project, not both" }, 400);
  }
  // By project name: for agents without a repo (e.g. meeting notes) checking for duplicates.
  if (projectName) {
    const byName = await resolveProjectByName(c, projectName);
    if ("response" in byName) return byName.response;
    return tasksResponse(c, byName.project);
  }
  const repo = raw ? normalizeRepo(raw) : null;
  if (!repo) {
    return c.json(
      { error: 'repo or project query param is required (repo as "owner/name" or a git remote URL)' },
      400
    );
  }
  const resolved = await resolveProject(c, repo);
  if ("response" in resolved) return resolved.response;
  return tasksResponse(c, resolved.project);
});

/**
 * Sets a task's status without logging time, e.g. when its PR merged or it turned
 * out to be done already. The task must belong to the job named by repo or project.
 */
agentRouter.patch("/tasks/:id", async (c) => {
  const taskId = Number(c.req.param("id"));
  if (!Number.isInteger(taskId) || taskId <= 0) {
    return c.json({ error: "Invalid task", fields: { id: "task id must be a positive integer" } }, 400);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = parseAgentTaskStatus(body);
  if (!parsed.ok) return c.json({ error: "Invalid task", fields: parsed.fields }, 400);
  const input = parsed.value;

  const resolved = input.repo
    ? await resolveProject(c, input.repo)
    : await resolveProjectByName(c, input.project ?? "");
  if ("response" in resolved) return resolved.response;

  const [task] = await db
    .update(tasks)
    .set({ status: input.status, updatedAt: new Date() })
    .where(and(eq(tasks.id, taskId), eq(tasks.projectId, resolved.project.id)))
    .returning();
  if (!task) return c.json({ error: `Task ${taskId} is not a task of ${resolved.project.name}` }, 404);
  return c.json({ task, project: resolved.project });
});

/** Links an existing task to a PR as the PR's work (Today's "Link to existing"). */
agentRouter.post("/tasks/:id/pull-requests", async (c) => {
  const taskId = Number(c.req.param("id"));
  const body = await c.req.json().catch(() => null);
  const fields: Record<string, string> = {};
  const repo = body && typeof body.repo === "string" ? normalizeRepo(body.repo) : null;
  const pr = body && typeof body.prUrl === "string" ? parsePrUrl(body.prUrl) : null;
  if (!repo) fields.repo = 'repo must be "owner/name" or a git remote URL';
  if (!pr) fields.prUrl = "prUrl must be a GitHub or Bitbucket pull request URL";
  if (!Number.isInteger(taskId) || taskId <= 0) fields.id = "task id must be a positive integer";
  if (!repo || !pr || Object.keys(fields).length > 0) return c.json({ error: "Invalid link", fields }, 400);

  const resolved = await resolveProject(c, repo);
  if ("response" in resolved) return resolved.response;
  const [task] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.projectId, resolved.project.id)));
  if (!task) return c.json({ error: `Task ${taskId} is not a task of ${resolved.project.name}` }, 404);

  const link = await linkTaskToPr(db, getHostClients(), taskId, pr, new Date(), "work");
  if (!link.linked) return c.json({ error: link.error ?? "Could not link the PR" }, 502);
  return c.json({ pullRequest: link.pullRequest }, 201);
});

/**
 * Logs hours the person reports, attached to the tasks they went to. Those
 * tasks are marked done unless markDone is false.
 */
agentRouter.post("/time-entries", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Body must be JSON", fields: {} }, 400);
  }

  const parsed = parseAgentTimeEntry(body);
  if (!parsed.ok) return c.json({ error: "Invalid time entry", fields: parsed.fields }, 400);
  const input = parsed.value;

  const resolved = await resolveProject(c, input.repo);
  if ("response" in resolved) return resolved.response;
  const projectId = resolved.project.id;

  if (input.taskIds.length > 0) {
    const found = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.projectId, projectId), inArray(tasks.id, input.taskIds)));
    const foundIds = new Set(found.map((t) => t.id));
    const missing = input.taskIds.filter((id) => !foundIds.has(id));
    if (missing.length > 0) {
      return c.json(
        {
          error: "Invalid time entry",
          fields: { taskIds: `Not tasks of ${resolved.project.name}: ${missing.join(", ")}` },
        },
        400
      );
    }
  }

  const result = await db.transaction(async (tx) => {
    // Same shape the Log time dialog saves: the date as UTC midnight, no end time.
    const [entry] = await tx
      .insert(timeEntries)
      .values({
        projectId,
        taskId: input.taskIds[0] ?? null,
        startedAt: new Date(`${input.date}T00:00:00Z`),
        durationMin: input.durationMin,
        notes: input.notes,
      })
      .returning();
    if (input.taskIds.length > 0) {
      await tx
        .insert(timeEntryTasks)
        .values(input.taskIds.map((taskId) => ({ timeEntryId: entry.id, taskId })));
    }
    const done =
      input.markDone && input.taskIds.length > 0
        ? await tx
            .update(tasks)
            .set({ status: "done", updatedAt: new Date() })
            .where(inArray(tasks.id, input.taskIds))
            .returning({ id: tasks.id, title: tasks.title })
        : [];
    return { entry: { ...entry, taskIds: input.taskIds }, markedDone: done };
  });

  return c.json({ ...result, project: resolved.project }, 201);
});

agentRouter.get("/projects", async (c) => {
  const raw = c.req.query("repo");
  // No repo: list active projects so an agent without a repo (e.g. meeting notes) can pick one.
  if (raw === undefined) return c.json({ projects: await activeProjects() });
  const repo = raw ? normalizeRepo(raw) : null;
  if (!repo) {
    return c.json(
      { error: 'repo query param must be "owner/name" or a git remote URL' },
      400
    );
  }
  const resolved = await resolveProject(c, repo);
  if ("response" in resolved) return resolved.response;
  return c.json({ project: resolved.project });
});

/** Used by the Repos field's folder picker: folder path -> owner/name from its origin remote. */
agentRouter.post("/resolve-folder", async (c) => {
  const body = await c.req.json().catch(() => null);
  const path = body && typeof body.path === "string" ? body.path : null;
  if (!path) return c.json({ error: "path is required" }, 400);
  const result = await resolveFolderRepo(path);
  if (!result.ok) return c.json({ error: result.error }, 400);
  return c.json({ repo: result.repo, path, host: result.host });
});

/** Opens the native folder dialog on this machine. Resolves when the user picks or cancels. */
agentRouter.post("/pick-folder", async (c) => {
  const result = await pickFolderNative();
  if (!result.ok) return c.json({ error: result.error }, 500);
  return c.json({ path: result.path });
});
