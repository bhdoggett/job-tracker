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
  branch: null, pullRequestId: null, taskIds: [], projectId: 3, projectName: "Spfio", ...over,
});
const resp = (items: ActivityItem[], unavailable: ActivityResponse["unavailable"] = []): ActivityResponse => ({ date: "2026-12-03", items, unavailable });

beforeEach(() => vi.resetAllMocks());

describe("DayActivity", () => {
  it("lists items as a timeline with a time, a labelled kind and the repo", async () => {
    forDay.mockResolvedValue(resp([
      item({ title: "fix: thing", at: "2026-12-03T15:00:00Z" }),
      item({ repo: "theotech/spfio-audience", kind: "pr_opened", title: "#299 Program UI", at: "2026-12-03T16:30:00Z" }),
      item({ kind: "pr_merged", title: "#1544 share saveDoc", at: "2026-12-03T17:05:00Z" }),
      item({ kind: "approved", title: "#12 Docs", at: "2026-12-03T18:00:00Z" }),
    ]));
    render(<DayActivity date="2026-12-03" onPick={vi.fn()} />);
    const list = await screen.findByRole("list", { name: "Your activity" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((r) => within(r).getByTestId("kind").textContent)).toEqual(["Commit", "Opened", "Merged", "Approved"]);
    expect(within(rows[1]).getByText("#299 Program UI")).toBeInTheDocument();
    expect(within(rows[1]).getByText("spfio-audience")).toBeInTheDocument();
    const time = within(rows[2]).getByText(/\d{1,2}:05/);
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("datetime", "2026-12-03T17:05:00Z");
    expect(rows[2]).toHaveAttribute("data-kind", "pr_merged");
    expect(forDay).toHaveBeenCalledWith("2026-12-03");
  });

  it("orders items by time even if they arrive out of order", async () => {
    forDay.mockResolvedValue(resp([
      item({ title: "later", at: "2026-12-03T18:00:00Z" }),
      item({ title: "earlier", at: "2026-12-03T09:00:00Z" }),
    ]));
    render(<DayActivity date="2026-12-03" onPick={vi.fn()} />);
    const rows = within(await screen.findByRole("list", { name: "Your activity" })).getAllByRole("listitem");
    expect(rows.map((r) => within(r).getByText(/earlier|later/).textContent)).toEqual(["earlier", "later"]);
  });

  describe("project filter", () => {
    const items = [
      item({ title: "spfio work", at: "2026-12-03T15:00:00Z" }),
      item({ title: "jobz work", repo: "bhdoggett/job-tracker", projectId: 9, projectName: "Jobz", at: "2026-12-03T16:00:00Z" }),
      item({ title: "more spfio", at: "2026-12-03T17:00:00Z" }),
    ];
    const titles = () =>
      within(screen.getByRole("list", { name: "Your activity" }))
        .getAllByRole("listitem")
        .map((r) => within(r).getByText(/^(spfio work|jobz work|more spfio)$/).textContent);

    it("shows a pill per project next to the title and filters to the picked one", async () => {
      forDay.mockResolvedValue(resp(items));
      render(<DayActivity date="2026-12-03" onPick={vi.fn()} />);
      const pills = await screen.findByRole("group", { name: "Filter by project" });
      expect(within(pills).getAllByRole("button").map((b) => b.textContent)).toEqual(["All", "Jobz", "Spfio"]);
      expect(within(pills).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
      expect(titles()).toEqual(["spfio work", "jobz work", "more spfio"]);

      await userEvent.click(within(pills).getByRole("button", { name: "Spfio" }));
      expect(within(pills).getByRole("button", { name: "Spfio" })).toHaveAttribute("aria-pressed", "true");
      expect(titles()).toEqual(["spfio work", "more spfio"]);

      // Clicking the picked pill again goes back to all.
      await userEvent.click(within(pills).getByRole("button", { name: "Spfio" }));
      expect(titles()).toEqual(["spfio work", "jobz work", "more spfio"]);
    });

    it("hides the pills when the day has only one project", async () => {
      forDay.mockResolvedValue(resp([items[0], items[2]]));
      render(<DayActivity date="2026-12-03" onPick={vi.fn()} />);
      await screen.findByRole("list", { name: "Your activity" });
      expect(screen.queryByRole("group", { name: "Filter by project" })).not.toBeInTheDocument();
    });

    it("shows everything again when the picked project has nothing on the new day", async () => {
      forDay.mockImplementation((date) =>
        Promise.resolve(date === "2026-12-03" ? resp(items) : resp([item({ title: "spfio work" }), item({ title: "more spfio" })]))
      );
      const { rerender } = render(<DayActivity date="2026-12-03" onPick={vi.fn()} />);
      await userEvent.click(await screen.findByRole("button", { name: "Jobz" }));
      expect(titles()).toEqual(["jobz work"]);
      rerender(<DayActivity date="2026-12-04" onPick={vi.fn()} />);
      await waitFor(() => expect(titles()).toEqual(["spfio work", "more spfio"]));
    });
  });

  it("calls onPick with the clicked item", async () => {
    const it1 = item({ title: "fix: thing" });
    forDay.mockResolvedValue(resp([it1]));
    const onPick = vi.fn();
    render(<DayActivity date="2026-12-03" onPick={onPick} />);
    await userEvent.click(await screen.findByRole("button", { name: /Commit fix: thing/ }));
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
    expect(await screen.findByRole("button", { name: /Commit new day/ })).toBeInTheDocument();
    resolveOld(resp([item({ title: "old day" })]));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Commit old day/ })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Commit new day/ })).toBeInTheDocument();
  });
});
