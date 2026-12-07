import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Project, Task } from "@job-tracker/shared";
import { TaskModal } from "./TaskModal";
import { tasksApi } from "../api/tasks";
import { timeEntriesApi } from "../api/time-entries";
import { pullRequestsApi } from "../api/pull-requests";

vi.mock("../api/tasks", () => ({ tasksApi: { create: vi.fn(), update: vi.fn(), delete: vi.fn() } }));
vi.mock("../api/time-entries", () => ({ timeEntriesApi: { list: vi.fn() } }));
vi.mock("../api/pull-requests", () => ({ pullRequestsApi: { forTask: vi.fn(), link: vi.fn(), unlink: vi.fn(), dismiss: vi.fn() } }));

const task = {
  id: 4, projectId: 3, title: "Old", description: "desc", status: "todo", dueDate: "2026-12-10",
  createdBy: null, sourceRef: null, createdAt: "", updatedAt: "",
} as Task;

const setup = (props: Partial<React.ComponentProps<typeof TaskModal>> = {}) => {
  const handlers = { onClose: vi.fn(), onSaved: vi.fn(), onDeleted: vi.fn() };
  render(<TaskModal task={task} {...handlers} {...props} />);
  return handlers;
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(timeEntriesApi.list).mockResolvedValue([]);
  vi.mocked(pullRequestsApi.forTask).mockResolvedValue([]);
});

describe("TaskModal", () => {
  it("shows details and time logs, with an Edit button", async () => {
    vi.mocked(timeEntriesApi.list).mockResolvedValue([
      { id: 1, startedAt: "2026-12-02T00:00:00.000Z", durationMin: 90, notes: "pairing" } as never,
    ]);
    setup({ actions: <button>Log time</button> });
    expect(screen.getByRole("dialog", { name: "Old" })).toBeInTheDocument();
    expect(await screen.findByText("pairing")).toBeInTheDocument();
    expect(timeEntriesApi.list).toHaveBeenCalledWith({ taskId: 4 });
    expect(screen.getByRole("button", { name: "Log time" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("edits status and saves, then closes", async () => {
    const updated = { ...task, status: "done" } as Task;
    vi.mocked(tasksApi.update).mockResolvedValue(updated);
    const { onSaved, onClose } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await userEvent.selectOptions(screen.getByLabelText("Status"), "done");
    await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    expect(tasksApi.update).toHaveBeenCalledWith(4, {
      title: "Old", description: "desc", status: "done", dueDate: "2026-12-10",
    });
    expect(onSaved).toHaveBeenCalledWith(updated);
    expect(onClose).toHaveBeenCalled();
  });

  it("deletes after confirming", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(tasksApi.delete).mockResolvedValue({ success: true });
    const { onDeleted } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(tasksApi.delete).toHaveBeenCalledWith(4);
    expect(onDeleted).toHaveBeenCalledWith(task);
  });

  it("adds a task to the picked project", async () => {
    vi.mocked(tasksApi.create).mockResolvedValue({ ...task, id: 9 });
    const projects = [{ id: 3, name: "Spfio", clientName: "TheoTech", hasClient: true }] as Project[];
    setup({ task: null, projects });
    await userEvent.type(screen.getByLabelText("Title"), "New");
    await userEvent.selectOptions(screen.getByDisplayValue("General — no specific project"), "3");
    await userEvent.click(screen.getByRole("button", { name: "Add Task" }));
    expect(tasksApi.create).toHaveBeenCalledWith(expect.objectContaining({ title: "New", projectId: 3 }));
  });

  it("lists linked PRs, marks 'found in' links, and unlinks in Edit mode", async () => {
    const base = { host: "bitbucket" as const, repo: "theotech/spfio-core", url: "https://bb/pr", authorIsMe: true, approvedByMe: false, sourceBranch: null, closedAt: null, updatedAt: "", projectId: 3, projectName: "Spfio" };
    vi.mocked(pullRequestsApi.forTask).mockResolvedValue([
      { ...base, id: 21, number: 1544, title: "share saveDoc", state: "merged", linkKind: "origin" },
      { ...base, id: 22, number: 1557, title: "Program tab", state: "open", linkKind: "work" },
    ] as never);
    vi.mocked(pullRequestsApi.unlink).mockResolvedValue({ success: true });
    setup();
    expect(await screen.findByRole("link", { name: /spfio-core #1544 share saveDoc/ })).toHaveAttribute("href", "https://bb/pr");
    expect(screen.getByText("found in")).toBeInTheDocument();
    expect(screen.getByText("merged")).toBeInTheDocument();
    expect(pullRequestsApi.forTask).toHaveBeenCalledWith(4);

    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await userEvent.click(screen.getByRole("button", { name: "Unlink spfio-core #1557" }));
    expect(pullRequestsApi.unlink).toHaveBeenCalledWith(22, 4);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Unlink spfio-core #1557" })).not.toBeInTheDocument());
  });

  it("starts a new task with the given title", () => {
    setup({ task: null, initialTitle: "From PR" });
    expect(screen.getByLabelText("Title")).toHaveValue("From PR");
  });
});
