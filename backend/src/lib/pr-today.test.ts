import { describe, it, expect } from "vitest";
import { selectMergedOpenTasks, selectUnlinkedPrs } from "./pr-today";

const NOW = new Date("2026-12-04T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

describe("selectUnlinkedPrs", () => {
  const pr = (over: Partial<Parameters<typeof selectUnlinkedPrs>[0][number]> & { n: number }) => ({
    state: "open" as const, closedAt: null, dismissedAt: null, linked: false, authorIsMe: true, approvedByMe: false, ...over,
  });

  it("keeps open, recently closed, unlinked, undismissed PRs I authored or approved", () => {
    const kept = selectUnlinkedPrs(
      [
        pr({ n: 1 }),
        pr({ n: 2, state: "merged", closedAt: daysAgo(3) }),
        pr({ n: 3, state: "merged", closedAt: daysAgo(15) }),
        pr({ n: 4, authorIsMe: false, approvedByMe: true }),
        pr({ n: 5, linked: true }),
        pr({ n: 6, dismissedAt: daysAgo(1) }),
        pr({ n: 7, authorIsMe: false, approvedByMe: false }),
        pr({ n: 8, state: "declined", closedAt: daysAgo(13) }),
      ],
      NOW
    );
    expect(kept.map((p) => p.n)).toEqual([1, 2, 4, 8]);
  });
});

describe("selectMergedOpenTasks", () => {
  const linkedAt = daysAgo(5);
  const t = (n: number, over: Partial<Parameters<typeof selectMergedOpenTasks>[0][number]> = {}) => ({
    n, status: "todo" as const, mergePromptDismissedAt: null, prs: [{ state: "merged" as const, linkedAt }], ...over,
  });

  it("keeps open tasks whose linked PRs are all closed", () => {
    const kept = selectMergedOpenTasks([
      t(1),
      t(2, { prs: [{ state: "merged", linkedAt }, { state: "open", linkedAt }] }),
      t(3, { status: "done" }),
      t(4, { prs: [] }),
      t(5, { prs: [{ state: "declined", linkedAt }] }),
      t(6, { status: "in_progress" }),
    ]);
    expect(kept.map((x) => x.n)).toEqual([1, 5, 6]);
  });

  it("respects Keep open until a PR is linked afterwards", () => {
    expect(selectMergedOpenTasks([t(1, { mergePromptDismissedAt: daysAgo(1) })])).toEqual([]);
    expect(
      selectMergedOpenTasks([t(1, { mergePromptDismissedAt: daysAgo(4), prs: [{ state: "merged", linkedAt: daysAgo(2) }] })]).map((x) => x.n)
    ).toEqual([1]);
  });
});
