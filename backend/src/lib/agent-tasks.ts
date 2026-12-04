import { z } from "zod";

/**
 * Normalize a git remote URL or "owner/name" string to lowercase "owner/name".
 * Host is ignored so https, scp-style SSH and ssh:// remotes all match.
 * Returns null when the input has fewer than two path segments.
 */
export function normalizeRepo(input: string): string | null {
  let s = input.trim();
  // Browser URLs pasted from GitHub/GitLab: drop the page path after the repo.
  s = s.replace(/\/(-|tree|blob|pull|pulls|issues|commit|commits|compare|actions|merge_requests)\/.*$/, "");
  s = s.replace(/\/+$/, "").replace(/\.git$/i, "");
  // scp-style "git@host:owner/name" -> "git@host/owner/name"
  s = s.replace(/^([^/:]+@[^/:]+):/, "$1/");
  s = s.replace(/^[a-z+]+:\/\//i, "");
  const parts = s.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  return parts.slice(-2).join("/").toLowerCase();
}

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

function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const optionalText = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v : null));

const agentTaskSchema = z.object({
  repo: z
    .string({ error: "repo is required" })
    .transform((v, ctx) => {
      const repo = normalizeRepo(v);
      if (!repo) {
        ctx.addIssue({ code: "custom", message: 'repo must be "owner/name" or a git remote URL' });
        return z.NEVER;
      }
      return repo;
    }),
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
  status: z
    .enum(["todo", "in_progress", "done"], { error: 'status must be "todo", "in_progress" or "done"' })
    .nullish()
    .transform((v) => v ?? "todo"),
  dueDate: z
    .string()
    .nullish()
    .refine((v) => v == null || (/^\d{4}-\d{2}-\d{2}$/.test(v) && isRealDate(v)), {
      message: "dueDate must be a real date in YYYY-MM-DD format",
    })
    .transform((v) => v ?? null),
  sourceRef: optionalText,
});

export type AgentTaskInput = z.output<typeof agentTaskSchema>;

export type ParseResult =
  | { ok: true; value: AgentTaskInput }
  | { ok: false; fields: Record<string, string> };

export function parseAgentTask(body: unknown): ParseResult {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, fields: { body: "Body must be a JSON object" } };
  }
  const result = agentTaskSchema.safeParse(body);
  if (result.success) return { ok: true, value: result.data };
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? "body");
    fields[key] ??= issue.message;
  }
  return { ok: false, fields };
}
