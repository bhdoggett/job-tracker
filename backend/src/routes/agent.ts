import { Hono } from "hono";
import type { Context } from "hono";
import { arrayContains } from "drizzle-orm";
import { db } from "../db/client";
import { projects, tasks } from "../db/schema/index";
import { normalizeRepo, parseAgentTask } from "../lib/agent-tasks";
import { resolveFolderRepo, pickFolderNative } from "../lib/repo-folder";

/**
 * Endpoints for coding agents to log follow-up tasks against the project
 * linked to the git repo they are working in.
 */
export const agentRouter = new Hono();

async function findProjectsByRepo(repo: string) {
  return db
    .select({ id: projects.id, name: projects.name, clientName: projects.clientName })
    .from(projects)
    .where(arrayContains(projects.repos, [repo]));
}

type ProjectRef = Awaited<ReturnType<typeof findProjectsByRepo>>[number];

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

  const resolved = await resolveProject(c, input.repo);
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

  return c.json({ task, project: resolved.project }, 201);
});

agentRouter.get("/projects", async (c) => {
  const raw = c.req.query("repo");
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
  return c.json({ repo: result.repo, path });
});

/** Opens the native folder dialog on this machine. Resolves when the user picks or cancels. */
agentRouter.post("/pick-folder", async (c) => {
  const result = await pickFolderNative();
  if (!result.ok) return c.json({ error: result.error }, 500);
  return c.json({ path: result.path });
});
