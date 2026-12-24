import { describe, it, expect } from "vitest";
import { normalizeRepo, normalizeRepos, parseAgentTask, parseAgentTaskStatus, cleanRepoPaths, matchProjectsByName } from "./agent-tasks";

describe("normalizeRepo", () => {
  it.each([
    ["bhdoggett/job-tracker", "bhdoggett/job-tracker"],
    ["https://github.com/BHDoggett/Job-Tracker.git", "bhdoggett/job-tracker"],
    ["git@github.com:bhdoggett/job-tracker.git", "bhdoggett/job-tracker"],
    ["ssh://git@gitlab.com/acme/site.git", "acme/site"],
    ["  https://github.com/a/b/  ", "a/b"],
    ["https://github.com/a/b/tree/main", "a/b"],
    ["https://github.com/a/b/blob/main/src/x.ts", "a/b"],
    ["https://github.com/a/b/pull/12", "a/b"],
    ["https://gitlab.com/acme/site/-/merge_requests/3", "acme/site"],
    ["acme/tree", "acme/tree"],
    ["https://github.com/acme/issues.git", "acme/issues"],
  ])("%s -> %s", (input, out) => expect(normalizeRepo(input)).toBe(out));

  it("rejects single segment", () => expect(normalizeRepo("job-tracker")).toBeNull());
  it("rejects empty", () => expect(normalizeRepo("   ")).toBeNull());
});

describe("normalizeRepos", () => {
  it("dedupes case variants and drops invalid", () =>
    expect(normalizeRepos(["A/B", "a/b.git", "x"])).toEqual(["a/b"]));
});

describe("parseAgentTask", () => {
  const base = { repo: "a/b", title: "Fix X", createdBy: "Claude Code" };

  it("applies defaults", () =>
    expect(parseAgentTask(base)).toEqual({
      ok: true,
      value: { ...base, project: null, description: null, status: "todo", dueDate: null, sourceRef: null, prUrl: null, prKind: "origin" },
    }));

  it("normalizes repo in output", () => {
    const r = parseAgentTask({ ...base, repo: "git@github.com:A/B.git" });
    expect(r.ok && r.value.repo).toBe("a/b");
  });

  it("requires createdBy", () => {
    const r = parseAgentTask({ repo: "a/b", title: "t" });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.fields.createdBy).toBeTruthy();
  });

  it("rejects bad status", () => expect(parseAgentTask({ ...base, status: "blocked" }).ok).toBe(false));
  it("accepts valid date", () => expect(parseAgentTask({ ...base, dueDate: "2026-02-28" }).ok).toBe(true));
  it("rejects impossible date", () => {
    const r = parseAgentTask({ ...base, dueDate: "2026-02-30" });
    expect(!r.ok && r.fields.dueDate).toBeTruthy();
  });
  it("rejects title over 255", () => expect(parseAgentTask({ ...base, title: "x".repeat(256) }).ok).toBe(false));
  it("rejects blank title", () => expect(parseAgentTask({ ...base, title: "   " }).ok).toBe(false));

  it("rejects unnormalizable repo", () => {
    const r = parseAgentTask({ ...base, repo: "nope" });
    expect(!r.ok && r.fields.repo).toBeTruthy();
  });

  it("rejects non-object body", () => expect(parseAgentTask(null).ok).toBe(false));
});

describe("cleanRepoPaths", () => {
  it("keeps only string paths for linked repos, keyed by normalized repo", () =>
    expect(
      cleanRepoPaths(["a/b", "c/d"], { "A/B": "/code/b", "x/y": "/code/y", "c/d": 5 })
    ).toEqual({ "a/b": "/code/b" }));
  it("handles non-object input", () => expect(cleanRepoPaths(["a/b"], null)).toEqual({}));
});

describe("parseAgentTask with project", () => {
  it("accepts project instead of repo", () => {
    const r = parseAgentTask({ project: " Spfio: Ongoing ", title: "t", createdBy: "c" });
    expect(r.ok && r.value).toMatchObject({ project: "Spfio: Ongoing", repo: null });
  });
  it("rejects both repo and project", () => {
    const r = parseAgentTask({ repo: "a/b", project: "X", title: "t", createdBy: "c" });
    expect(!r.ok && r.fields.project).toBeTruthy();
  });
  it("rejects neither", () => {
    const r = parseAgentTask({ title: "t", createdBy: "c" });
    expect(!r.ok && r.fields.repo).toBeTruthy();
  });
  it("rejects a blank project", () => {
    const r = parseAgentTask({ project: "  ", title: "t", createdBy: "c" });
    expect(r.ok).toBe(false);
  });
});

describe("matchProjectsByName", () => {
  const ps = [{ name: "Spfio: Ongoing" }, { name: "Acme" }, { name: "acme" }];
  it("matches case-insensitively, trimmed", () => expect(matchProjectsByName(ps, "  spfio: ongoing ")).toHaveLength(1));
  it("returns all duplicates", () => expect(matchProjectsByName(ps, "ACME")).toHaveLength(2));
  it("returns none", () => expect(matchProjectsByName(ps, "nope")).toEqual([]));
});

describe("parseAgentTask prUrl", () => {
  const base = { repo: "theotech/spfio-core", title: "t", createdBy: "Claude Code" };
  it("parses a Bitbucket PR URL", () => {
    const r = parseAgentTask({ ...base, prUrl: "https://bitbucket.org/theotech/spfio-core/pull-requests/1544" });
    expect(r.ok && r.value.prUrl).toEqual({ host: "bitbucket", repo: "theotech/spfio-core", number: 1544 });
  });
  it("rejects a URL that is not a PR", () => {
    const r = parseAgentTask({ ...base, prUrl: "https://bitbucket.org/theotech/spfio-core/src/main" });
    expect(!r.ok && r.fields.prUrl).toBe("prUrl must be a GitHub or Bitbucket pull request URL");
  });
  it("is null when absent", () => {
    const r = parseAgentTask(base);
    expect(r.ok && r.value.prUrl).toBeNull();
  });
  it("links as 'found in' unless prKind is 'work'", () => {
    const pr = "https://bitbucket.org/theotech/spfio-core/pull-requests/1544";
    const dflt = parseAgentTask({ ...base, prUrl: pr });
    expect(dflt.ok && dflt.value.prKind).toBe("origin");
    const work = parseAgentTask({ ...base, prUrl: pr, prKind: "work" });
    expect(work.ok && work.value.prKind).toBe("work");
  });
  it("rejects an unknown prKind", () => {
    const r = parseAgentTask({ ...base, prKind: "mine" });
    expect(!r.ok && r.fields.prKind).toBe('prKind must be "work" or "origin"');
  });
});

describe("parseAgentTaskStatus", () => {
  it("accepts a repo and a status", () =>
    expect(parseAgentTaskStatus({ repo: "git@github.com:a/b.git", status: "done" })).toEqual({
      ok: true,
      value: { repo: "a/b", project: null, status: "done" },
    }));

  it("accepts a project name instead of a repo", () =>
    expect(parseAgentTaskStatus({ project: " Jobz ", status: "in_progress" })).toEqual({
      ok: true,
      value: { repo: null, project: "Jobz", status: "in_progress" },
    }));

  it("requires a status", () => {
    const r = parseAgentTaskStatus({ repo: "a/b" });
    expect(!r.ok && r.fields.status).toBeTruthy();
  });

  it("rejects an unknown status", () => {
    const r = parseAgentTaskStatus({ repo: "a/b", status: "closed" });
    expect(!r.ok && r.fields.status).toBeTruthy();
  });

  it("requires exactly one of repo or project", () => {
    const none = parseAgentTaskStatus({ status: "done" });
    expect(!none.ok && none.fields.repo).toBeTruthy();
    const both = parseAgentTaskStatus({ repo: "a/b", project: "Jobz", status: "done" });
    expect(!both.ok && both.fields.project).toBeTruthy();
  });
});
