import { z } from "zod";
import { isRealDate, parseBody, repoField, type Parsed } from "./agent-tasks";

const agentTimeEntrySchema = z
  .object({
    repo: repoField,
    hours: z
      .number({ error: "hours must be a number" })
      .gt(0, "hours must be more than 0")
      .max(24, "hours must be at most 24"),
    date: z
      .string({ error: "date is required (YYYY-MM-DD)" })
      .refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && isRealDate(v), {
        message: "date must be a real date in YYYY-MM-DD format",
      }),
    notes: z
      .string()
      .trim()
      .nullish()
      .transform((v) => (v ? v : null)),
    taskIds: z
      .array(z.number().int().positive(), { error: "taskIds must be a list of task ids" })
      .nullish()
      .transform((v) => [...new Set(v ?? [])]),
    // The person names the tasks the hours went to, which are normally finished.
    markDone: z.boolean().nullish().transform((v) => v ?? true),
  })
  .transform(({ hours, ...rest }) => ({ ...rest, durationMin: Math.round(hours * 60) }));

export type AgentTimeEntryInput = z.output<typeof agentTimeEntrySchema>;

export function parseAgentTimeEntry(body: unknown): Parsed<AgentTimeEntryInput> {
  return parseBody(agentTimeEntrySchema, body);
}
