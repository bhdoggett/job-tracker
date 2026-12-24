import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { parse } from "yaml";
import type { OpportunityQuery } from "../../db/schema/opportunities";

/** Where `swamp start` put the job-search workspace's workflow. */
export const DEFAULT_SWAMP_WORKFLOW = "~/.swamp/workspaces/job-search/workflows/workflow-job-search.yaml";

export interface ImportedSettings {
  queries: OpportunityQuery[];
  candidate: string | null;
  priorities: string | null;
  location: string | null;
}

interface Step {
  name?: string;
  task?: { behavior?: string; methodName?: string; inputs?: Record<string, unknown> };
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * Pull the searches, candidate profile, priorities and location out of the
 * swamp job-search workflow YAML: search steps are the Exa `search` calls, the
 * profile and priorities sit on the verify step, and the location is named in
 * the scoring step's location question.
 */
export function parseSwampWorkflow(source: string): ImportedSettings {
  const doc = parse(source) as { jobs?: { steps?: Step[] }[] } | null;
  const steps = (doc?.jobs ?? []).flatMap((j) => j.steps ?? []);
  const queries: OpportunityQuery[] = [];
  let candidate: string | null = null;
  let priorities: string | null = null;
  let location: string | null = null;

  for (const step of steps) {
    const inputs = step.task?.inputs ?? {};
    if (step.task?.methodName === "search" && str(inputs.query)) {
      const domains = Array.isArray(inputs.includeDomains)
        ? inputs.includeDomains.filter((d): d is string => typeof d === "string")
        : [];
      queries.push({
        label: str(inputs.label) ?? step.name ?? `search ${queries.length + 1}`,
        query: str(inputs.query)!,
        ...(domains.length ? { includeDomains: domains } : {}),
      });
    }
    if (step.task?.methodName === "verify") {
      candidate ??= str(inputs.candidate);
      priorities ??= str(inputs.priorities);
    }
    const questions = inputs.questions as Record<string, { instructions?: string }> | undefined;
    const where = questions?.location_fit?.instructions?.match(/living in (.+?),?\s+take this job/i);
    if (where) location ??= where[1].trim();
  }
  return { queries, candidate, priorities, location };
}

export async function readSwampWorkflow(path = DEFAULT_SWAMP_WORKFLOW): Promise<ImportedSettings> {
  const resolved = path.replace(/^~(?=\/)/, homedir());
  return parseSwampWorkflow(await readFile(resolved, "utf8"));
}
