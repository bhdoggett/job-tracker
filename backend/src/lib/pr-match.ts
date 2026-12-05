import { parsePrUrl, type GitHost } from "@job-tracker/shared";

type RepoRef = { host: GitHost; repo: string };

/**
 * Finds the PR a task's free-text source_ref points at:
 * a PR URL; "<repo name> PR <n>" / "<repo name> #<n>" naming exactly one project repo;
 * or a bare "PR <n>" / "#<n>" when the project has a single repo.
 */
export function matchSourceRef(sourceRef: string | null, projectRepos: RepoRef[]): (RepoRef & { number: number }) | null {
  if (!sourceRef) return null;

  const url = sourceRef.match(/https?:\/\/\S+/)?.[0];
  if (url) {
    const parsed = parsePrUrl(url.replace(/[).,]+$/, ""));
    if (parsed) return parsed;
  }

  const named = sourceRef.match(/([\w.-]+)\s+(?:PR\s*#?|#)(\d+)/i);
  if (named) {
    const name = named[1].toLowerCase();
    const hits = projectRepos.filter((r) => r.repo.split("/")[1] === name);
    if (hits.length === 1) return { ...hits[0], number: Number(named[2]) };
    if (name !== "pr") return null;
  }

  const bare = sourceRef.match(/(?:^|[\s(])(?:PR\s*#?|#)(\d+)\b/i);
  if (bare && projectRepos.length === 1) return { ...projectRepos[0], number: Number(bare[1]) };
  return null;
}
