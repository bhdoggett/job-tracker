import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ActivityItem } from "@job-tracker/shared";
import { DayActivity } from "./DayActivity";
import { activityApi, type ActivityResponse } from "../../api/activity";

vi.mock("../../api/activity", () => ({ activityApi: { forDay: vi.fn() } }));
const forDay = vi.mocked(activityApi.forDay);

const item = (over: Partial<ActivityItem>): ActivityItem => ({
  kind: "commit", host: "bitbucket", repo: "theotech/spfio-core", title: "fix: thing", url: "u", at: "2026-12-03T15:00:00Z",
  branch: null, pullRequestId: null, taskIds: [], ...over,
});
const resp = (items: ActivityItem[], unavailable: ActivityResponse["unavailable"] = []): ActivityResponse => ({ date: "2026-12-03", items, unavailable });

beforeEach(() => vi.resetAllMocks());

describe("DayActivity", () => {
  it("groups items by repo and describes each kind", async () => {
    forDay.mockResolvedValue(resp([
      item({ title: "fix: thing" }),
      item({ repo: "theotech/spfio-audience", kind: "pr_opened", title: "#299 Program UI" }),
      item({ kind: "pr_merged", title: "#1544 share saveDoc" }),
    ]));
    render(<DayActivity date="2026-12-03" onPick={vi.fn()} />);
    const core = await screen.findByRole("group", { name: "spfio-core" });
    expect(within(core).getByRole("button", { name: "commit · fix: thing" })).toBeInTheDocument();
    expect(within(core).getByRole("button", { name: "merged #1544 share saveDoc" })).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "spfio-audience" })).getByRole("button", { name: "opened #299 Program UI" })).toBeInTheDocument();
    expect(forDay).toHaveBeenCalledWith("2026-12-03");
  });

  it("calls onPick with the clicked item", async () => {
    const it1 = item({ title: "fix: thing" });
    forDay.mockResolvedValue(resp([it1]));
    const onPick = vi.fn();
    render(<DayActivity date="2026-12-03" onPick={onPick} />);
    await userEvent.click(await screen.findByRole("button", { name: "commit · fix: thing" }));
    expect(onPick).toHaveBeenCalledWith(it1);
  });

  it("says when there is no activity, and which host is unavailable", async () => {
    forDay.mockResolvedValue(resp([], ["bitbucket"]));
    render(<DayActivity date="2026-12-03" onPick={vi.fn()} />);
    expect(await screen.findByText("No activity this day")).toBeInTheDocument();
    expect(screen.getByText("Bitbucket activity unavailable")).toBeInTheDocument();
  });

  it("refetches on a date change and ignores a late response for the old date", async () => {
    let resolveOld!: (r: ActivityResponse) => void;
    forDay.mockImplementation((date) =>
      date === "2026-12-02"
        ? new Promise((r) => { resolveOld = r; })
        : Promise.resolve(resp([item({ title: "new day" })]))
    );
    const { rerender } = render(<DayActivity date="2026-12-02" onPick={vi.fn()} />);
    rerender(<DayActivity date="2026-12-03" onPick={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "commit · new day" })).toBeInTheDocument();
    resolveOld(resp([item({ title: "old day" })]));
    await waitFor(() => expect(screen.queryByRole("button", { name: "commit · old day" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "commit · new day" })).toBeInTheDocument();
  });
});
