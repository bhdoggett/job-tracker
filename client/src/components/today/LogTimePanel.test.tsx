import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Project, Task } from "@job-tracker/shared";
import { LogTimePanel, parseHours } from "./LogTimePanel";
import { tasksApi } from "../../api/tasks";
import { timeEntriesApi } from "../../api/time-entries";
import { activityApi } from "../../api/activity";

vi.mock("../../api/tasks", () => ({ tasksApi: { list: vi.fn(), create: vi.fn() } }));
vi.mock("../../api/time-entries", () => ({ timeEntriesApi: { list: vi.fn(), create: vi.fn() } }));
vi.mock("../../api/activity", () => ({ activityApi: { forDay: vi.fn() } }));

const project = (id: number, name: string) => ({ id, name, status: "active" }) as Project;
const projects = [project(3, "Spfio: Ongoing"), project(5, "Acme")];
const task = (id: number, title: string, projectId = 3): Task => ({
  id, projectId, title, description: null, status: "todo", dueDate: null,
  createdBy: null, sourceRef: null, prAutoLinkedAt: null, mergePromptDismissedAt: null, createdAt: "", updatedAt: "",
});

describe("parseHours", () => {
  it.each([["1.5", 90], ["1,5", 90], ["2", 120], [" 0.25 ", 15]])("%s -> %s minutes", (i, m) => expect(parseHours(i)).toBe(m));
  it.each(["0", "-1", "", "abc", "1.5h"])("rejects %s", (i) => expect(parseHours(i)).toBeNull());
});

describe("LogTimePanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(tasksApi.list).mockImplementation(async (p) =>
      p?.projectId === 3 ? [task(11, "Write docs")] : []
    );
    vi.mocked(timeEntriesApi.list).mockResolvedValue([]);
    vi.mocked(timeEntriesApi.create).mockResolvedValue({} as never);
    vi.mocked(activityApi.forDay).mockResolvedValue({ date: "2026-12-03", items: [], unavailable: [] });
  });

  const setup = (overrides: Partial<React.ComponentProps<typeof LogTimePanel>> = {}) => {
    const onLogged = vi.fn();
    render(
      <LogTimePanel projects={projects} defaultProjectId={3} date="2026-12-03" prefill={null} onLogged={onLogged} {...overrides} />
    );
    return { onLogged };
  };

  it("defaults the project and loads its open tasks", async () => {
    setup();
    expect(screen.getByRole("combobox", { name: "Project" })).toHaveValue("3");
    await waitFor(() => expect(tasksApi.list).toHaveBeenCalledWith({ projectId: 3 }));
  });

  it("reloads tasks when the project changes", async () => {
    setup();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Project" }), "5");
    await waitFor(() => expect(tasksApi.list).toHaveBeenCalledWith({ projectId: 5 }));
  });

  it("disables Log until hours are valid", async () => {
    setup();
    const log = screen.getByRole("button", { name: "Log" });
    expect(log).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Hours" }), "0");
    expect(log).toBeDisabled();
    await userEvent.clear(screen.getByRole("textbox", { name: "Hours" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Hours" }), "1,5");
    expect(log).toBeEnabled();
  });

  it("logs time with the chosen task and keeps project and date", async () => {
    const { onLogged } = setup();
    await userEvent.type(screen.getByRole("combobox", { name: "Task" }), "docs");
    await userEvent.click(await screen.findByRole("option", { name: "Write docs" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Hours" }), "1.5");
    await userEvent.type(screen.getByRole("textbox", { name: "Notes" }), "drafted");
    await userEvent.click(screen.getByRole("button", { name: "Log" }));
    await waitFor(() =>
      expect(timeEntriesApi.create).toHaveBeenCalledWith({
        projectId: 3,
        taskIds: [11],
        startedAt: "2026-12-03T00:00:00.000Z",
        durationMin: 90,
        notes: "drafted",
      })
    );
    expect(onLogged).toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Hours" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Notes" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Task" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Project" })).toHaveValue("3");
  });

  it("logs without a task", async () => {
    setup();
    await userEvent.type(screen.getByRole("textbox", { name: "Hours" }), "2");
    await userEvent.click(screen.getByRole("button", { name: "Log" }));
    await waitFor(() =>
      expect(timeEntriesApi.create).toHaveBeenCalledWith(expect.objectContaining({ taskIds: [], notes: null }))
    );
  });

  it("applies a prefill from a due task", async () => {
    setup({ prefill: { projectId: 5, task: task(21, "Acme thing", 5) } });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Project" })).toHaveValue("5"));
    expect(screen.getByRole("combobox", { name: "Task" })).toHaveValue("Acme thing");
  });
});

describe("LogTimePanel activity", () => {
  const activity = (title: string, taskIds: number[] = []) => ({
    kind: "commit" as const, host: "bitbucket" as const, repo: "theotech/spfio-core", title, url: "u",
    at: "2026-12-03T15:00:00Z", branch: null, pullRequestId: null, taskIds, projectId: 3, projectName: "Spfio",
  });

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(tasksApi.list).mockImplementation(async (p) => (p?.projectId === 3 ? [task(11, "Write docs")] : []));
    vi.mocked(timeEntriesApi.list).mockResolvedValue([]);
    vi.mocked(activityApi.forDay).mockResolvedValue({
      date: "2026-12-03", unavailable: [],
      items: [activity("fix: thing"), activity("docs: guide", [11]), activity("other job", [99])],
    });
  });

  const setup = () =>
    render(<LogTimePanel projects={projects} defaultProjectId={3} date="2026-12-03" prefill={null} onLogged={vi.fn()} />);

  it("appends a clicked item to Notes once", async () => {
    setup();
    await userEvent.click(await screen.findByRole("button", { name: /Commit fix: thing/ }));
    await userEvent.click(screen.getByRole("button", { name: /Commit fix: thing/ }));
    expect(screen.getByRole("textbox", { name: "Notes" })).toHaveValue("fix: thing");
    await userEvent.click(screen.getByRole("button", { name: /Commit other job/ }));
    expect(screen.getByRole("textbox", { name: "Notes" })).toHaveValue("fix: thing; other job");
    expect(screen.getByRole("combobox", { name: "Task" })).toHaveValue("");
  });

  it("picks the item's task when it is one of the project's tasks", async () => {
    setup();
    await waitFor(() => expect(tasksApi.list).toHaveBeenCalled());
    await userEvent.click(await screen.findByRole("button", { name: /Commit docs: guide/ }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Task" })).toHaveValue("Write docs"));
  });
});
