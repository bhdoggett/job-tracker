import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { promisify } from "node:util";
import { hostFromRemote, type GitHost } from "@job-tracker/shared";
import { normalizeRepo } from "./agent-tasks";

const run = promisify(execFile);

export type FolderRepoResult =
  | { ok: true; repo: string; host: GitHost | null }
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

  return { ok: true, repo, host: hostFromRemote(remote!) };
}

export type PickFolderResult = { ok: true; path: string | null } | { ok: false; error: string };

interface ProcessOutput {
  code: number;
  stdout: string;
  stderr: string;
}

/** Interprets osascript `choose folder` output. Cancel (-128) is not an error. */
export function parsePickedFolder({ code, stdout, stderr }: ProcessOutput): PickFolderResult {
  if (code === 0) {
    const path = stdout.trim().replace(/(.)\/+$/, "$1");
    return { ok: true, path: path || null };
  }
  if (stderr.includes("-128")) return { ok: true, path: null };
  return { ok: false, error: `Could not open the folder picker: ${stderr.trim()}` };
}

/**
 * Opens the native macOS folder dialog from the (local) backend, so the picker
 * works in a plain browser as well as in Electron. Waits for the user.
 */
export async function pickFolderNative(): Promise<PickFolderResult> {
  if (process.platform !== "darwin") {
    return { ok: false, error: "The folder picker is only available on macOS" };
  }
  const script = [
    "activate",
    'POSIX path of (choose folder with prompt "Choose a project folder")',
  ];
  return new Promise((resolve) => {
    execFile(
      "osascript",
      script.flatMap((line) => ["-e", line]),
      { timeout: 10 * 60 * 1000 },
      (err, stdout, stderr) => {
        const code = err ? (typeof err.code === "number" ? err.code : 1) : 0;
        resolve(parsePickedFolder({ code, stdout: String(stdout), stderr: String(stderr) }));
      }
    );
  });
}
