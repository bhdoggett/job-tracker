import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { promisify } from "node:util";
import { normalizeRepo } from "./agent-tasks";

const run = promisify(execFile);

export type FolderRepoResult =
  | { ok: true; repo: string }
  | { ok: false; error: string };

async function git(dir: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await run("git", ["-C", dir, ...args], { timeout: 5000 });
    return stdout.trim();
  } catch {
    return null;
  }
}

/** Reads the origin remote of the git repo containing `dir` and normalizes it to owner/name. */
export async function resolveFolderRepo(dir: string): Promise<FolderRepoResult> {
  if (!isAbsolute(dir)) return { ok: false, error: "Path must be absolute" };

  const info = await stat(dir).catch(() => null);
  if (!info?.isDirectory()) return { ok: false, error: "Folder not found" };

  if ((await git(dir, ["rev-parse", "--is-inside-work-tree"])) !== "true") {
    return { ok: false, error: "This folder isn't a git repo" };
  }

  const remote = await git(dir, ["remote", "get-url", "origin"]);
  const repo = remote ? normalizeRepo(remote) : null;
  if (!repo) return { ok: false, error: "No origin remote in this folder" };

  return { ok: true, repo };
}
