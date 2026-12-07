import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { resolveFolderRepo, parsePickedFolder } from "./repo-folder";

let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "repo-folder-"));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

async function gitRepo(name: string, remote?: string): Promise<string> {
  const dir = join(root, name);
  await mkdir(dir);
  execFileSync("git", ["init", "-q", dir]);
  if (remote) execFileSync("git", ["-C", dir, "remote", "add", "origin", remote]);
  return dir;
}

describe("resolveFolderRepo", () => {
  it("returns normalized origin remote", async () => {
    const dir = await gitRepo("a", "git@github.com:Acme/Site.git");
    expect(await resolveFolderRepo(dir)).toEqual({ ok: true, repo: "acme/site", host: "github" });
  });

  it("reports a Bitbucket host, and null for other hosts", async () => {
    const bb = await gitRepo("bb", "git@bitbucket.org:theotech/spfio-core.git");
    expect(await resolveFolderRepo(bb)).toEqual({ ok: true, repo: "theotech/spfio-core", host: "bitbucket" });
    const gl = await gitRepo("gl", "https://gitlab.com/acme/x.git");
    expect(await resolveFolderRepo(gl)).toEqual({ ok: true, repo: "acme/x", host: null });
  });

  it("works from a subfolder of the repo", async () => {
    const dir = await gitRepo("b", "https://github.com/acme/api.git");
    const sub = join(dir, "src");
    await mkdir(sub);
    expect(await resolveFolderRepo(sub)).toEqual({ ok: true, repo: "acme/api", host: "github" });
  });

  it("rejects a folder with no origin remote", async () => {
    const dir = await gitRepo("c");
    expect(await resolveFolderRepo(dir)).toEqual({ ok: false, error: "No origin remote in this folder" });
  });

  it("rejects a folder that is not a git repo", async () => {
    const dir = join(root, "plain");
    await mkdir(dir);
    expect(await resolveFolderRepo(dir)).toEqual({ ok: false, error: "This folder isn't a git repo" });
  });

  it("rejects a missing folder", async () => {
    expect(await resolveFolderRepo(join(root, "nope"))).toEqual({ ok: false, error: "Folder not found" });
  });

  it("rejects a relative path", async () => {
    expect(await resolveFolderRepo("code/x")).toEqual({ ok: false, error: "Path must be absolute" });
  });
});

describe("parsePickedFolder", () => {
  it("strips the trailing slash from the chosen path", () =>
    expect(parsePickedFolder({ code: 0, stdout: "/Users/me/code/site/\n", stderr: "" })).toEqual({
      ok: true,
      path: "/Users/me/code/site",
    }));
  it("treats user cancel as null", () =>
    expect(
      parsePickedFolder({ code: 1, stdout: "", stderr: "execution error: User canceled. (-128)" })
    ).toEqual({ ok: true, path: null }));
  it("reports other failures", () =>
    expect(parsePickedFolder({ code: 1, stdout: "", stderr: "boom" })).toEqual({
      ok: false,
      error: "Could not open the folder picker: boom",
    }));
});
