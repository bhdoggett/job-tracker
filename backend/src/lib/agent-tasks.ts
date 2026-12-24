import { z } from "zod";
import { normalizeRepo, parsePrUrl } from "@job-tracker/shared";

export { normalizeRepo };

export function normalizeRepos(inputs: string[]): string[] {
  const out = new Set<string>();
  for (const input of inputs) {
    const repo = normalizeRepo(input);
    if (repo) out.add(repo);
  }
  return [...out];
}

/**
 * Local folder paths remembered per linked repo (display only; matching uses repos).
 * Keeps entries whose normalized key is in `repos` and whose value is a string.
 */
export function cleanRepoPaths(repos: string[], input: unknown): Record<string, string> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return {};
  const linked = new Set(repos);
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    const repo = normalizeRepo(key);
    if (repo && linked.has(repo) && typeof value === "string") out[repo] = value;
  }
  return out;
}

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const optionalText = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v : null));

export const repoField = z
  .string({ error: "repo is required" })
  .transform((v, ctx) => {
    const repo = normalizeRepo(v);
    if (!repo) {
      ctx.addIssue({ code: "custom", message: 'repo must be "owner/name" or a git remote URL' });
      return z.NEVER;
    }
    return repo;
  });

// Exactly one of repo (coding agents) or project name (e.g. meeting notes, no repo).
const projectRefFields = {
  repo: repoField.nullish().transform((v) => v ?? null),
  project: z
    .string({ error: "project must be a project name" })
    .trim()
    .min(1, "project must not be blank")
    .max(255, "project must be at most 255 characters")
    .nullish()
    .transform((v) => v ?? null),
};

function requireOneProjectRef(v: { repo: string | null; project: string | null }, ctx: z.RefinementCtx) {
  if (v.repo && v.project) {
    ctx.addIssue({ code: "custom", path: ["project"], message: "Send either repo or project, not both" });
  } else if (!v.repo && !v.project) {
    ctx.addIssue({ code: "custom", path: ["repo"], message: "repo or project is required" });
  }
}

const statusField = z.enum(["todo", "in_progress", "done"], {
  error: 'status must be "todo", "in_progress" or "done"',
});

const agentTaskSchema = z.object({
  ...projectRefFields,
  title: z
    .string({ error: "title is required" })
    .trim()
    .min(1, "title is required")
    .max(255, "title must be at most 255 characters"),
  createdBy: z
    .string({ error: "createdBy is required: name the agent adding this task" })
    .trim()
    .min(1, "createdBy is required: name the agent adding this task")
    .max(100, "createdBy must be at most 100 characters"),
  description: optionalText,
  status: statusField.nullish().transform((v) => v ?? "todo"),
  dueDate: z
    .string()
    .nullish()
    .refine((v) => v == null || (/^\d{4}-\d{2}-\d{2}$/.test(v) && isRealDate(v)), {
      message: "dueDate must be a real date in YYYY-MM-DD format",
    })
    .transform((v) => v ?? null),
  sourceRef: optionalText,
  /** Web URL of the PR the task came from; the task is linked to it as "found in". */
  prUrl: z
    .string({ error: "prUrl must be a GitHub or Bitbucket pull request URL" })
    .nullish()
    .transform((v, ctx) => {
      if (v == null || v.trim() === "") return null;
      const parsed = parsePrUrl(v);
      if (!parsed) {
        ctx.addIssue({ code: "custom", message: "prUrl must be a GitHub or Bitbucket pull request URL" });
        return z.NEVER;
      }
      return parsed;
    }),
  /**
   * How prUrl relates to the task: "origin" (default) = the task was found in that PR;
   * "work" = the task is the PR's work, so Today stops listing the PR as needing a task.
   */
  prKind: z
    .enum(["work", "origin"], { error: 'prKind must be "work" or "origin"' })
    .nullish()
    .transform((v) => v ?? "origin"),
}).superRefine(requireOneProjectRef);

/** Body of PATCH /api/agent/tasks/:id: set a task's status without logging time. */
const agentTaskStatusSchema = z
  .object({ ...projectRefFields, status: statusField })
  .superRefine(requireOneProjectRef);

/** Projects whose name matches `name`, ignoring case and surrounding spaces. */
export function matchProjectsByName<T extends { name: string }>(projects: T[], name: string): T[] {
  const wanted = name.trim().toLocaleLowerCase();
  return projects.filter((p) => p.name.trim().toLocaleLowerCase() === wanted);
}

export type AgentTaskInput = z.output<typeof agentTaskSchema>;

export type ParseResult = Parsed<AgentTaskInput>;

export type Parsed<T> = { ok: true; value: T } | { ok: false; fields: Record<string, string> };

/** Validates a JSON body, reporting the first problem per top-level field. */
export function parseBody<S extends z.ZodType>(schema: S, body: unknown): Parsed<z.output<S>> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, fields: { body: "Body must be a JSON object" } };
  }
  const result = schema.safeParse(body);
  if (result.success) return { ok: true, value: result.data };
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? "body");
    fields[key] ??= issue.message;
  }
  return { ok: false, fields };
}

export function parseAgentTask(body: unknown): ParseResult {
  return parseBody(agentTaskSchema, body);
}

export type AgentTaskStatusInput = z.output<typeof agentTaskStatusSchema>;

export function parseAgentTaskStatus(body: unknown): Parsed<AgentTaskStatusInput> {
  return parseBody(agentTaskStatusSchema, body);
}
