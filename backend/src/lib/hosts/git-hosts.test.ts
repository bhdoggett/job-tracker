import { describe, it, expect } from "vitest";
import { hostFromRemote, parsePrUrl } from "@job-tracker/shared";

describe("hostFromRemote", () => {
  it.each([
    ["git@bitbucket.org:theotech/spfio-core.git", "bitbucket"],
    ["https://github.com/bhdoggett/job-tracker.git", "github"],
    ["ssh://git@github.com/o/r", "github"],
    ["https://user@bitbucket.org/theotech/spfio-core.git", "bitbucket"],
    ["https://gitlab.com/o/r", null],
    ["theotech/spfio-core", null],
  ])("%s -> %s", (remote, host) => expect(hostFromRemote(remote)).toBe(host));
});

describe("parsePrUrl", () => {
  it("parses Bitbucket PR URLs, with or without a trailing page", () => {
    expect(parsePrUrl("https://bitbucket.org/theotech/spfio-core/pull-requests/1544/diff")).toEqual({
      host: "bitbucket", repo: "theotech/spfio-core", number: 1544,
    });
    expect(parsePrUrl("https://bitbucket.org/theotech/spfio-core/pull-requests/1544")).toMatchObject({ number: 1544 });
  });
  it("parses GitHub PR URLs and lowercases the repo", () => {
    expect(parsePrUrl("https://github.com/BHDoggett/Job-Tracker/pull/7")).toEqual({
      host: "github", repo: "bhdoggett/job-tracker", number: 7,
    });
  });
  it("rejects non-PR URLs", () => {
    expect(parsePrUrl("https://github.com/o/r/issues/7")).toBeNull();
    expect(parsePrUrl("https://gitlab.com/o/r/-/merge_requests/3")).toBeNull();
    expect(parsePrUrl("not a url")).toBeNull();
  });
});
