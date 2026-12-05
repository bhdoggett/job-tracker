import { describe, it, expect, vi } from "vitest";
import { cleanRepoHosts, resolveRepoHost } from "./repo-hosts";

describe("resolveRepoHost", () => {
  const folderHost = vi.fn(async (path: string) => (path === "/code/core" ? ("bitbucket" as const) : null));

  it("prefers the stored host", async () => {
    const p = { repoHosts: { "o/r": "github" as const }, repoPaths: { "o/r": "/code/core" } };
    expect(await resolveRepoHost(p, "o/r", folderHost)).toBe("github");
  });
  it("falls back to the linked folder's remote", async () => {
    expect(await resolveRepoHost({ repoHosts: {}, repoPaths: { "o/r": "/code/core" } }, "o/r", folderHost)).toBe("bitbucket");
  });
  it("is null when neither is known", async () => {
    expect(await resolveRepoHost({ repoHosts: {}, repoPaths: {} }, "o/r", folderHost)).toBeNull();
    expect(await resolveRepoHost({ repoHosts: {}, repoPaths: { "o/r": "/nope" } }, "o/r", folderHost)).toBeNull();
  });
});

describe("cleanRepoHosts", () => {
  it("keeps linked repos with a valid host, normalizing keys", () => {
    expect(cleanRepoHosts({ "TheoTech/Core": "bitbucket", "o/gone": "github", "o/r": "gitlab", "o/x": 3 }, ["theotech/core", "o/r", "o/x"]))
      .toEqual({ "theotech/core": "bitbucket" });
  });
  it("returns {} for non-objects", () => {
    expect(cleanRepoHosts(null, ["o/r"])).toEqual({});
    expect(cleanRepoHosts(["github"], ["o/r"])).toEqual({});
  });
});
