import { describe, it, expect } from "vitest";
import { buildHostClients } from "./index";

describe("buildHostClients", () => {
  it("includes Bitbucket only when an API key is set; GitHub always (it checks gh lazily)", () => {
    expect(Object.keys(buildHostClients({ BITBUCKET_API_KEY: null, BITBUCKET_WORKSPACES: [] })).sort()).toEqual(["github"]);
    expect(Object.keys(buildHostClients({ BITBUCKET_API_KEY: "k", BITBUCKET_WORKSPACES: ["theotech"] })).sort()).toEqual(["bitbucket", "github"]);
  });
});

describe("parseWorkspaces", async () => {
  const { parseWorkspaces } = await import("../env-parse");
  it("splits, trims, lowercases and drops blanks", () => {
    expect(parseWorkspaces(" TheoTech, acme ,,")).toEqual(["theotech", "acme"]);
    expect(parseWorkspaces(undefined)).toEqual([]);
  });
});
