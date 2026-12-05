import type { PrState } from "@job-tracker/shared";

const RECENT_DAYS = 14;

/** PRs I authored or approved with no task: open, or closed in the last 14 days; not dismissed. */
export function selectUnlinkedPrs<
  T extends { state: PrState; closedAt: Date | null; dismissedAt: Date | null; linked: boolean; authorIsMe: boolean; approvedByMe: boolean },
>(prs: T[], now: Date): T[] {
  const cutoff = now.getTime() - RECENT_DAYS * 86_400_000;
  return prs.filter(
    (p) =>
      !p.linked &&
      !p.dismissedAt &&
      (p.authorIsMe || p.approvedByMe) &&
      (p.state === "open" || (p.closedAt !== null && p.closedAt.getTime() >= cutoff))
  );
}

/**
 * Tasks to offer "Mark done?": not done, with linked PRs that are all merged or declined,
 * unless Keep open was chosen after the latest link.
 */
export function selectMergedOpenTasks<
  T extends { status: "todo" | "in_progress" | "done"; mergePromptDismissedAt: Date | null; prs: { state: PrState; linkedAt: Date }[] },
>(tasks: T[]): T[] {
  return tasks.filter((t) => {
    if (t.status === "done" || t.prs.length === 0) return false;
    if (t.prs.some((p) => p.state === "open")) return false;
    const dismissed = t.mergePromptDismissedAt;
    return !dismissed || t.prs.some((p) => p.linkedAt > dismissed);
  });
}
