import { execFile } from "node:child_process";
import { promisify } from "node:util";

export type PathKind = "test" | "source" | "excluded";
export type GitRunner = (cwd: string, args: string[]) => Promise<string>;

export interface NumstatCommit {
  sha: string;
  authorDate: string;
  subject: string;
  files: { added: number | null; path: string }[];
}

const RS = "\x1e";
const US = "\x1f";
const LOCKFILES = new Set(["package-lock.json", "yarn.lock", "pnpm-lock.yaml"]);
const EXCLUDED_SEGMENTS = new Set(["fixtures", "__fixtures__", "__snapshots__", "dist"]);
const TEST_SEGMENTS = new Set(["test", "tests", "e2e"]);

/** Counting rules: lockfiles, JSON, fixtures, snapshots and dist are left out; tests by name or folder. */
export function classifyPath(path: string): PathKind {
  const parts = path.split("/");
  const name = parts[parts.length - 1];
  const dirs = parts.slice(0, -1);
  if (LOCKFILES.has(name) || name.endsWith(".json") || name.endsWith(".snap")) return "excluded";
  if (dirs.some((d) => EXCLUDED_SEGMENTS.has(d))) return "excluded";
  if (name.includes(".test.") || name.includes(".spec.") || dirs.some((d) => TEST_SEGMENTS.has(d))) return "test";
  return "source";
}

/** Parses `git log --numstat --format=%x1e%H%x1f%aI%x1f%s`. */
export function parseNumstat(out: string): NumstatCommit[] {
  return out
    .split(RS)
    .filter((chunk) => chunk.trim())
    .map((chunk) => {
      const [header, ...rows] = chunk.split("\n");
      const [sha, authorDate, subject] = header.split(US);
      const files = rows
        .map((row) => row.split("\t"))
        .filter((cols) => cols.length >= 3)
        .map(([added, , ...path]) => ({ added: added === "-" ? null : Number(added), path: path.join("\t") }));
      return { sha, authorDate, subject, files };
    });
}

/** `--all` sees a rebased commit and its original; a rebase keeps author date and subject. */
export function dedupeRebased(commits: NumstatCommit[]): NumstatCommit[] {
  const seen = new Set<string>();
  return commits.filter((c) => {
    const key = `${c.authorDate}${US}${c.subject}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function lineStats(commits: NumstatCommit[]): { linesAdded: number; testLinesAdded: number } {
  let linesAdded = 0;
  let testLinesAdded = 0;
  for (const { files } of commits) {
    for (const f of files) {
      if (f.added === null) continue;
      const kind = classifyPath(f.path);
      if (kind === "excluded") continue;
      linesAdded += f.added;
      if (kind === "test") testLinesAdded += f.added;
    }
  }
  return { linesAdded, testLinesAdded };
}

const exec = promisify(execFile);
const defaultRunner: GitRunner = async (cwd, args) =>
  (await exec("git", args, { cwd, timeout: 60_000, maxBuffer: 64 * 1024 * 1024 })).stdout;

/** Lines I added across the linked local clones in the range, by author date. */
export async function gitStats(
  repoPaths: Record<string, string>,
  range: { start: Date; end: Date },
  run: GitRunner = defaultRunner
): Promise<{ linesAdded: number; testLinesAdded: number; testShare: number | null; skippedRepos: string[] }> {
  let linesAdded = 0;
  let testLinesAdded = 0;
  const skippedRepos: string[] = [];
  for (const [repo, path] of Object.entries(repoPaths)) {
    try {
      const email = (await run(path, ["config", "user.email"])).trim();
      if (!email) throw new Error("no user.email");
      // --since uses committer date; filter by author date below so rebased work stays in its month.
      const out = await run(path, [
        "log", "--all", "--no-merges", "--numstat", `--author=${email}`,
        `--since=${range.start.toISOString()}`, `--format=${RS}%H${US}%aI${US}%s`,
      ]);
      const commits = dedupeRebased(parseNumstat(out)).filter((c) => {
        const at = new Date(c.authorDate);
        return at >= range.start && at < range.end;
      });
      const s = lineStats(commits);
      linesAdded += s.linesAdded;
      testLinesAdded += s.testLinesAdded;
    } catch {
      skippedRepos.push(repo);
    }
  }
  return {
    linesAdded,
    testLinesAdded,
    testShare: linesAdded > 0 ? Math.round((testLinesAdded / linesAdded) * 100) / 100 : null,
    skippedRepos,
  };
}
