import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import type { TodayResponse, TaskWithProject, InvoiceWithProject, Project } from "@job-tracker/shared";
import { TodayPage } from "./TodayPage";
import { todayApi } from "../api/today";
import { invoicesApi } from "../api/invoices";
import { projectsApi } from "../api/projects";
import { tasksApi } from "../api/tasks";
import { timeEntriesApi } from "../api/time-entries";
import { activityApi } from "../api/activity";
import { localToday } from "../lib/localDate";
import { act } from "@testing-library/react";

vi.mock("../api/today", () => ({ todayApi: { get: vi.fn() } }));
vi.mock("../api/activity", () => ({ activityApi: { forDay: vi.fn() } }));
vi.mock("../api/invoices", () => ({ invoicesApi: { autoDraft: vi.fn() } }));
vi.mock("../api/projects", () => ({ projectsApi: { list: vi.fn() } }));
vi.mock("../api/tasks", () => ({ tasksApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() } }));
vi.mock("../lib/localDate", () => ({ localToday: vi.fn(() => "2026-12-04") }));
vi.mock("../api/time-entries", () => ({ timeEntriesApi: { list: vi.fn(), create: vi.fn() } }));

let nextId = 1;
const task = (title: string, over: Partial<TaskWithProject> = {}): TaskWithProject => ({
  id: nextId++, projectId: 3, projectName: "Spfio: Ongoing", title, description: null, status: "todo",
  dueDate: null, createdBy: null, sourceRef: null, prAutoLinkedAt: null, mergePromptDismissedAt: null, createdAt: "", updatedAt: "", ...over,
});
const invoice = (over: Partial<InvoiceWithProject>): InvoiceWithProject =>
  ({ id: 1, projectId: 3, projectName: "Spfio: Ongoing", invoiceNumber: "INV-2026-016", status: "draft",
     issuedDate: "2026-12-04", dueDate: null, total: "990.00", ...over }) as InvoiceWithProject;

const week = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].map((date, i) => ({
  date, minutes: i < 2 ? 300 : 0,
}));

function response(over: Partial<TodayResponse> = {}): TodayResponse {
  return {
    today: "2026-12-04",
    weekStart: "2026-11-30",
    due: { overdue: [], today: [], thisWeek: [] },
    undated: [],
    week,
    invoices: { drafts: [], unpaid: [] },
    lastProjectId: 3,
    unlinkedPrs: [],
    mergedOpenTasks: [],
    ...over,
  };
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <TodayPage />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(invoicesApi.autoDraft).mockResolvedValue([]);
  vi.mocked(projectsApi.list).mockResolvedValue([
    { id: 3, name: "Spfio: Ongoing", status: "active" } as Project,
    { id: 5, name: "Acme", status: "active" } as Project,
  ]);
  vi.mocked(tasksApi.list).mockResolvedValue([]);
  vi.mocked(timeEntriesApi.list).mockResolvedValue([]);
  vi.mocked(activityApi.forDay).mockResolvedValue({ date: "2026-12-04", items: [], unavailable: [] });
  vi.mocked(timeEntriesApi.create).mockResolvedValue({} as never);
  vi.mocked(localToday).mockReturnValue("2026-12-04");
});

describe("TodayPage", () => {
  it("auto-drafts invoices before loading Today", async () => {
    vi.mocked(todayApi.get).mockResolvedValue(response());
    renderPage();
    await waitFor(() => expect(todayApi.get).toHaveBeenCalled());
    expect(vi.mocked(invoicesApi.autoDraft).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(todayApi.get).mock.invocationCallOrder[0]
    );
  });

  it("groups due tasks and expands undated ones", async () => {
    vi.mocked(todayApi.get).mockResolvedValue(
      response({
        due: {
          overdue: [task("Old docs", { dueDate: "2026-12-01" })],
          today: [task("Security review", { dueDate: "2026-12-04" })],
          thisWeek: [task("Captioner", { dueDate: "2026-12-08" })],
        },
        undated: [task("Someday A"), task("Someday B")],
      })
    );
    renderPage();
    expect(await screen.findByText("Old docs")).toBeInTheDocument();
    expect(screen.getByText("Security review")).toBeInTheDocument();
    expect(screen.getByText("Captioner")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Overdue" })).toBeInTheDocument();
    expect(screen.queryByText("Someday A")).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: /Open, no date \(2\)/ });
    await userEvent.click(toggle);
    expect(document.getElementById(toggle.getAttribute("aria-controls") ?? "")).toContainElement(screen.getByText("Someday A"));
    expect(screen.getByText("Someday A")).toBeInTheDocument();
  });

  it("says when nothing is due", async () => {
    vi.mocked(todayApi.get).mockResolvedValue(response());
    renderPage();
    expect(await screen.findByText("Nothing due this week.")).toBeInTheDocument();
  });

  it("hides the invoice card when nothing needs attention", async () => {
    vi.mocked(todayApi.get).mockResolvedValue(response());
    renderPage();
    await screen.findByText("Nothing due this week.");
    expect(screen.queryByRole("region", { name: "Invoices" })).not.toBeInTheDocument();
  });

  it("shows drafts and unpaid invoices", async () => {
    vi.mocked(todayApi.get).mockResolvedValue(
      response({
        invoices: {
          drafts: [invoice({ id: 16 })],
          unpaid: [invoice({ id: 14, invoiceNumber: "INV-2026-014", status: "sent", issuedDate: "2026-11-10", total: "225.00" })],
        },
      })
    );
    renderPage();
    const card = await screen.findByRole("region", { name: "Invoices" });
    expect(within(card).getByText(/INV-2026-016/)).toBeInTheDocument();
    expect(within(card).getByText(/draft ready/)).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /Review & send/ })).toHaveAttribute("href", "/invoices/16");
    expect(within(card).getByText(/sent 24 days ago/)).toBeInTheDocument();
  });

  it("Log time on a due task pre-fills the panel", async () => {
    const t = task("Security review", { dueDate: "2026-12-04" });
    vi.mocked(todayApi.get).mockResolvedValue(response({ due: { overdue: [], today: [t], thisWeek: [] } }));
    renderPage();
    await userEvent.click(await screen.findByText("Security review"));
    await userEvent.click(screen.getByRole("button", { name: "Log time" }));
    expect(screen.getByRole("combobox", { name: "Project" })).toHaveValue("3");
    expect(screen.getByRole("combobox", { name: "Task" })).toHaveValue("Security review");
    expect(screen.getByRole("textbox", { name: "Hours" })).toHaveFocus();
  });

  it("business tasks have no Log time button", async () => {
    const t = task("Renew BPOL", { projectId: null, projectName: null, dueDate: "2026-12-04" });
    vi.mocked(todayApi.get).mockResolvedValue(response({ due: { overdue: [], today: [t], thisWeek: [] } }));
    renderPage();
    await userEvent.click(await screen.findByText("Renew BPOL"));
    expect(screen.getByRole("dialog", { name: "Renew BPOL" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log time" })).not.toBeInTheDocument();
  });

  it("selecting a missing day and stepping back a week", async () => {
    vi.mocked(todayApi.get).mockResolvedValue(response());
    renderPage();
    const wed = await screen.findByRole("button", { name: /^Wed 2/ });
    await userEvent.click(wed);
    expect(wed).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Previous week" }));
    await waitFor(() => expect(todayApi.get).toHaveBeenLastCalledWith("2026-11-23"));
  });

  it("refreshes after logging time", async () => {
    vi.mocked(todayApi.get).mockResolvedValue(response());
    renderPage();
    await userEvent.type(await screen.findByRole("textbox", { name: "Hours" }), "1");
    await userEvent.click(screen.getByRole("button", { name: "Log" }));
    await waitFor(() => expect(todayApi.get).toHaveBeenCalledTimes(2));
    expect(timeEntriesApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 3, startedAt: "2026-12-04T00:00:00.000Z", durationMin: 60 })
    );
  });

  it("on a weekend selects today and logs there", async () => {
    const fullWeek = [...week, { date: "2026-12-05", minutes: 0 }, { date: "2026-12-06", minutes: 0 }];
    vi.mocked(todayApi.get).mockResolvedValue(response({ today: "2026-12-05", week: fullWeek }));
    renderPage();
    expect(await screen.findByRole("button", { name: /^Sat 5/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Logging for Sat, Dec 5/)).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Hours" }), "2");
    await userEvent.click(screen.getByRole("button", { name: "Log" }));
    await waitFor(() =>
      expect(timeEntriesApi.create).toHaveBeenCalledWith(expect.objectContaining({ startedAt: "2026-12-05T00:00:00.000Z" }))
    );
    expect(await screen.findByText("Logged 2h on Sat, Dec 5")).toBeInTheDocument();
  });

  it("ignores an older week response that arrives after a newer one", async () => {
    let resolveSlow: (r: TodayResponse) => void = () => {};
    vi.mocked(todayApi.get)
      .mockResolvedValueOnce(response())
      .mockImplementationOnce(() => new Promise((r) => { resolveSlow = r; }))
      .mockResolvedValueOnce(response({ weekStart: "2026-11-16", week: week.map((d, i) => ({ ...d, date: `2026-11-${16 + i}` })) }));
    renderPage();
    const prev = await screen.findByRole("button", { name: "Previous week" });
    await userEvent.click(prev);
    await userEvent.click(prev);
    expect(await screen.findByRole("button", { name: /^Mon 16/ })).toBeInTheDocument();
    resolveSlow(response({ weekStart: "2026-11-23", week: week.map((d, i) => ({ ...d, date: `2026-11-${23 + i}` })) }));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByRole("button", { name: /^Mon 16/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Mon 23/ })).not.toBeInTheDocument();
  });

  it("edits a task from its popup and refreshes", async () => {
    const t = task("Security review", { dueDate: "2026-12-04" });
    vi.mocked(todayApi.get).mockResolvedValue(response({ due: { overdue: [], today: [t], thisWeek: [] } }));
    vi.mocked(tasksApi.update).mockResolvedValue({ ...t, status: "in_progress" });
    renderPage();
    await userEvent.click(await screen.findByText("Security review"));
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await userEvent.selectOptions(screen.getByDisplayValue("To Do"), "in_progress");
    await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    expect(tasksApi.update).toHaveBeenCalledWith(t.id, expect.objectContaining({ status: "in_progress" }));
    await waitFor(() => expect(todayApi.get).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("moves to the new day when the page regains focus after midnight", async () => {
    const nextWeek = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]
      .map((date) => ({ date, minutes: 0 }));
    vi.mocked(todayApi.get)
      .mockResolvedValueOnce(response({ today: "2026-12-06", week: [...week, { date: "2026-12-05", minutes: 0 }, { date: "2026-12-06", minutes: 0 }] }))
      .mockResolvedValueOnce(response({ today: "2026-12-07", weekStart: "2026-12-07", week: nextWeek }));
    vi.mocked(localToday).mockReturnValue("2026-12-06");
    renderPage();
    expect(await screen.findByText("Sunday, December 6")).toBeInTheDocument();
    vi.mocked(localToday).mockReturnValue("2026-12-07");
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(await screen.findByText("Monday, December 7")).toBeInTheDocument();
    expect(todayApi.get).toHaveBeenLastCalledWith(undefined);
    expect(invoicesApi.autoDraft).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: /^Mon 7/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps a past week in view but updates today after midnight", async () => {
    vi.mocked(todayApi.get).mockImplementation(async (weekStart?: string) => response(weekStart ? { weekStart } : {}));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Previous week" }));
    await waitFor(() => expect(todayApi.get).toHaveBeenLastCalledWith("2026-11-23"));
    const calls = vi.mocked(todayApi.get).mock.calls.length;
    vi.mocked(localToday).mockReturnValue("2026-12-05");
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(todayApi.get).toHaveBeenCalledTimes(calls + 1));
    expect(todayApi.get).toHaveBeenLastCalledWith("2026-11-23");
  });

  it("does not reload on focus when the day has not changed", async () => {
    vi.mocked(todayApi.get).mockResolvedValue(response());
    renderPage();
    await screen.findByText("Nothing due this week.");
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(todayApi.get).toHaveBeenCalledTimes(1);
  });
});
