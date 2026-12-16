import { describe, it, expect } from "vitest";
import { classifyPath, dedupeRebased, gitStats, lineStats, parseNumstat, type GitRunner } from "./git-stats";

const RS = "\x1e";
const US = "\x1f";
const sample =
  `${RS}aaa${US}2026-12-02T10:00:00-05:00${US}feat: one\n\n10\t2\tsrc/a.ts\n5\t0\tsrc/a.test.ts\n-\t-\timg.png\n` +
  `${RS}bbb${US}2026-12-03T10:00:00-05:00${US}fix: two\n\n3\t1\tpackage-lock.json\n`;

describe("classifyPath", () => {
  it("finds tests", () => {
    for (const p of ["src/a.test.ts", "src/b.spec.tsx", "e2e/login.ts", "pkg/tests/x.ts", "pkg/test/y.ts"]) expect(classifyPath(p)).toBe("test");
  });
  it("finds source", () => {
    expect(classifyPath("src/a.ts")).toBe("source");
    expect(classifyPath("src/testing-utils.ts")).toBe("source");
  });
  it("excludes lockfiles, json, fixtures, snapshots and dist", () => {
    for (const p of ["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "a/b.json", "x/__fixtures__/y.ts", "x/fixtures/y.ts", "a.snap", "x/__snapshots__/y.ts", "dist/x.js", "pkg/dist/x.js"]) {
      expect(classifyPath(p)).toBe("excluded");
    }
  });
});

describe("parseNumstat", () => {
  it("reads commits and file rows, binary as null", () => {
    const commits = parseNumstat(sample);
    expect(commits).toHaveLength(2);
    expect(commits[0]).toEqual({
      sha: "aaa", authorDate: "2026-12-02T10:00:00-05:00", subject: "feat: one",
      files: [{ added: 10, path: "src/a.ts" }, { added: 5, path: "src/a.test.ts" }, { added: null, path: "img.png" }],
    });
  });
});

describe("dedupeRebased", () => {
  it("drops a rebased copy with the same author date and subject", () => {
    const [a] = parseNumstat(sample);
    expect(dedupeRebased([a, { ...a, sha: "ccc" }])).toHaveLength(1);
  });
});

describe("lineStats", () => {
  it("counts source and test lines, skipping excluded and binary", () => {
    expect(lineStats(parseNumstat(sample))).toEqual({ linesAdded: 15, testLinesAdded: 5 });
  });
});

describe("gitStats", () => {
  const range = { start: new Date(2026, 11, 1), end: new Date(2027, 0, 1) };

  it("skips a repo whose clone is missing and totals the rest", async () => {
    const calls: string[][] = [];
    const run: GitRunner = async (cwd, args) => {
      calls.push([cwd, ...args]);
      if (cwd === "/gone") throw new Error("ENOENT");
      if (args[0] === "config") return "ben@example.com\n";
      return `${RS}a${US}2026-12-02T10:00:00Z${US}s\n\n300\t0\tsrc/a.ts\n100\t0\tsrc/a.test.ts\n`;
    };
    const out = await gitStats({ "o/gone": "/gone", "o/core": "/core" }, range, run);
    expect(out).toEqual({ linesAdded: 400, testLinesAdded: 100, testShare: 0.25, skippedRepos: ["o/gone"] });
    const log = calls.find((c) => c[0] === "/core" && c[1] === "log")!;
    expect(log).toEqual(expect.arrayContaining(["--all", "--no-merges", "--numstat", "--author=ben@example.com"]));
    expect(log).toContain(`--since=${range.start.toISOString()}`);
    expect(log.some((a) => a.startsWith("--until"))).toBe(false); // committer date would drop late-rebased work
  });

  it("testShare is null when nothing was added", async () => {
    const run: GitRunner = async (_cwd, args) => (args[0] === "config" ? "ben@example.com" : "");
    expect(await gitStats({ "o/core": "/core" }, range, run)).toEqual({ linesAdded: 0, testLinesAdded: 0, testShare: null, skippedRepos: [] });
  });

  it("drops commits outside the range by author date", async () => {
    const run: GitRunner = async (_cwd, args) =>
      args[0] === "config" ? "ben@example.com" : `${RS}a${US}2026-11-30T10:00:00Z${US}s\n\n50\t0\tsrc/a.ts\n`;
    expect((await gitStats({ "o/core": "/core" }, range, run)).linesAdded).toBe(0);
  });
});
