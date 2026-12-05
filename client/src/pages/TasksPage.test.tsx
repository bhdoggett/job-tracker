import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import type { Task } from "@job-tracker/shared";
import { TasksPage } from "./TasksPage";
import { tasksApi } from "../api/tasks";
import { projectsApi } from "../api/projects";
import { timeEntriesApi } from "../api/time-entries";

vi.mock("../api/tasks", () => ({ tasksApi: { list: vi.fn(), update: vi.fn(), create: vi.fn(), delete: vi.fn() } }));
vi.mock("../api/projects", () => ({ projectsApi: { list: vi.fn() } }));
vi.mock("../api/time-entries", () => ({ timeEntriesApi: { list: vi.fn() } }));

const task = {
  id: 9, projectId: null, title: "Renew BPOL", description: null, status: "todo",
  dueDate: null, createdBy: null, sourceRef: null, createdAt: "", updatedAt: "",
} as Task;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(tasksApi.list).mockResolvedValue([task]);
  vi.mocked(projectsApi.list).mockResolvedValue([]);
  vi.mocked(timeEntriesApi.list).mockResolvedValue([]);
});

describe("TasksPage", () => {
  it("edits a task's status from its popup and updates the list", async () => {
    vi.mocked(tasksApi.update).mockResolvedValue({ ...task, status: "in_progress" });
    render(<MemoryRouter><TasksPage /></MemoryRouter>);
    await userEvent.click(await screen.findByText("Renew BPOL"));
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await userEvent.selectOptions(screen.getByDisplayValue("To Do"), "in_progress");
    await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    expect(tasksApi.update).toHaveBeenCalledWith(9, expect.objectContaining({ status: "in_progress" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("in progress", { exact: false })).toBeInTheDocument();
  });
});
