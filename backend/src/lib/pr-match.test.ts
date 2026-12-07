import { describe, it, expect } from "vitest";
import { matchSourceRef } from "./pr-match";

const core = { host: "bitbucket" as const, repo: "theotech/spfio-core" };
const audience = { host: "bitbucket" as const, repo: "theotech/spfio-audience" };
const repos = [core, audience];

describe("matchSourceRef", () => {
  it("matches '<repo name> PR <n>'", () => {
    expect(matchSourceRef("refactor/shared-save-doc (spfio-core PR 1544)", repos)).toEqual({ ...core, number: 1544 });
  });
  it("matches '<repo name> #<n>'", () => {
    expect(matchSourceRef("spfio-audience #212", repos)).toEqual({ ...audience, number: 212 });
  });
  it("matches a PR URL", () => {
    expect(matchSourceRef("https://bitbucket.org/theotech/spfio-core/pull-requests/9", repos)).toEqual({ ...core, number: 9 });
  });
  it("matches a bare PR number only when the project has one repo", () => {
    expect(matchSourceRef("PR 12", repos)).toBeNull();
    expect(matchSourceRef("PR 12", [core])).toEqual({ ...core, number: 12 });
    expect(matchSourceRef("#12", [core])).toEqual({ ...core, number: 12 });
  });
  it("returns null for a branch name, an unknown repo or nothing", () => {
    expect(matchSourceRef("feat/program-tab-feedback", repos)).toBeNull();
    expect(matchSourceRef("other-repo PR 3", repos)).toBeNull();
    expect(matchSourceRef(null, repos)).toBeNull();
    expect(matchSourceRef("PR 1", [])).toBeNull();
  });
});
