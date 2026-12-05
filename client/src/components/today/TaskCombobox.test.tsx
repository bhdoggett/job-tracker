import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Task } from "@job-tracker/shared";
import { TaskCombobox, sortTasksForPicker } from "./TaskCombobox";

let id = 1;
const task = (title: string, dueDate: string | null = null): Task => ({
  id: id++, projectId: 3, title, description: null, status: "todo", dueDate,
  createdBy: null, sourceRef: null, prAutoLinkedAt: null, mergePromptDismissedAt: null, createdAt: "", updatedAt: "",
});

describe("sortTasksForPicker", () => {
  it("puts due-dated first (soonest), then recent, then the rest by title", () => {
    const B = task("B"), Z = task("Z", "2026-12-10"), C = task("C"), Y = task("Y", "2026-12-05"), A = task("A");
    expect(sortTasksForPicker([B, Z, C, Y, A], new Set([C.id])).map((t) => t.title)).toEqual(["Y", "Z", "C", "A", "B"]);
  });
});

describe("TaskCombobox", () => {
  const tasks = [task("Fix login bug"), task("Write docs")];

  it("filters tasks case-insensitively", async () => {
    render(<TaskCombobox tasks={tasks} value={null} onChange={vi.fn()} onCreate={vi.fn()} />);
    await userEvent.type(screen.getByRole("combobox", { name: "Task" }), "fix");
    expect(await screen.findByRole("option", { name: "Fix login bug" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Write docs" })).not.toBeInTheDocument();
  });

  it("selects an existing task", async () => {
    const onChange = vi.fn();
    render(<TaskCombobox tasks={tasks} value={null} onChange={onChange} onCreate={vi.fn()} />);
    await userEvent.type(screen.getByRole("combobox", { name: "Task" }), "docs");
    await userEvent.click(await screen.findByRole("option", { name: "Write docs" }));
    expect(onChange).toHaveBeenCalledWith(tasks[1]);
  });

  it("offers to create a task that doesn't exist, then selects it", async () => {
    const created = task("New thing");
    const onCreate = vi.fn().mockResolvedValue(created);
    const onChange = vi.fn();
    render(<TaskCombobox tasks={tasks} value={null} onChange={onChange} onCreate={onCreate} />);
    await userEvent.type(screen.getByRole("combobox", { name: "Task" }), "New thing");
    await userEvent.click(await screen.findByRole("option", { name: '+ Create task "New thing"' }));
    expect(onCreate).toHaveBeenCalledWith("New thing");
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(created));
  });

  it("shows only the create option when there are no tasks", async () => {
    render(<TaskCombobox tasks={[]} value={null} onChange={vi.fn()} onCreate={vi.fn()} />);
    await userEvent.type(screen.getByRole("combobox", { name: "Task" }), "Plan");
    expect(await screen.findAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option", { name: '+ Create task "Plan"' })).toBeInTheDocument();
  });

  it("shows an error and keeps the typed title when creating fails", async () => {
    const onCreate = vi.fn().mockRejectedValue(new Error("Server said no"));
    const onChange = vi.fn();
    render(<TaskCombobox tasks={[]} value={null} onChange={onChange} onCreate={onCreate} />);
    const input = screen.getByRole("combobox", { name: "Task" });
    await userEvent.type(input, "New thing");
    await userEvent.click(await screen.findByRole("option", { name: '+ Create task "New thing"' }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Server said no");
    expect(input).toHaveValue("New thing");
    expect(onChange).not.toHaveBeenCalled();
  });
});
