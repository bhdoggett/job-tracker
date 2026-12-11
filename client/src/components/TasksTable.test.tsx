import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Task } from "@job-tracker/shared";
import { TasksTable } from "./TasksTable";

let nextId = 1;
const task = (title: string, status: Task["status"]): Task => ({
  id: nextId++,
  projectId: 1,
  title,
  description: null,
  status,
  dueDate: null,
  createdBy: null,
  sourceRef: null,
  prAutoLinkedAt: null,
  mergePromptDismissedAt: null,
  createdAt: "",
  updatedAt: "",
});

const tasks = [
  task("Zeta in progress", "in_progress"),
  task("Old done", "done"),
  task("Beta todo", "todo"),
  task("Alpha in progress", "in_progress"),
  task("Gamma todo", "todo"),
];

const openTitles = () =>
  within(screen.getAllByRole("rowgroup")[1])
    .getAllByRole("row")
    .map((r) => within(r).getAllByRole("cell")[0].textContent);

describe("TasksTable", () => {
  it("lists todo first, then in progress, each by title", () => {
    render(<TasksTable tasks={tasks} onRowClick={() => {}} />);
    expect(openTitles()).toEqual(["Beta todo", "Gamma todo", "Alpha in progress", "Zeta in progress"]);
  });

  it("collapses done tasks by default and expands on click", async () => {
    render(<TasksTable tasks={tasks} onRowClick={() => {}} />);
    expect(screen.queryByText("Old done")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Done \(1\)/ }));
    expect(screen.getByText("Old done")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Done \(1\)/ }));
    expect(screen.queryByText("Old done")).not.toBeInTheDocument();
  });

  it("hides the done section when there are no done tasks", () => {
    render(<TasksTable tasks={[task("Only todo", "todo")]} onRowClick={() => {}} />);
    expect(screen.queryByRole("button", { name: /Done/ })).not.toBeInTheDocument();
  });

  it("still sorts by title when the header is clicked", async () => {
    render(<TasksTable tasks={tasks} onRowClick={() => {}} />);
    await userEvent.click(screen.getByText(/^Title/));
    expect(openTitles()).toEqual(["Alpha in progress", "Beta todo", "Gamma todo", "Zeta in progress"]);
  });

  it("shows the empty message only when there are no tasks at all", () => {
    render(<TasksTable tasks={[task("Old done", "done")]} onRowClick={() => {}} />);
    expect(screen.queryByText("No tasks yet.")).not.toBeInTheDocument();
    expect(screen.getByText("No open tasks.")).toBeInTheDocument();
  });

  it("shows a PR pill: open while any linked PR is open, merged once all are closed", () => {
    render(
      <TasksTable
        tasks={[
          { ...task("Has open PR", "todo"), prStates: ["merged", "open"] },
          { ...task("All merged", "todo"), prStates: ["merged", "declined"] },
          { ...task("No PR", "todo"), prStates: [] },
        ]}
        onRowClick={() => {}}
      />
    );
    expect(openTitles()).toEqual(["All mergedPR merged", "Has open PRPR open", "No PR"]);
  });

  it("flags done tasks that are in no time entry", async () => {
    const list = [
      { ...task("Unlogged done", "done"), hasTime: false },
      { ...task("Logged done", "done"), hasTime: true },
      { ...task("Open, no time", "todo"), hasTime: false },
    ];
    render(<TasksTable tasks={list} onRowClick={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /Done \(2\)/ }));
    const flagged = screen.getAllByText("No time");
    expect(flagged).toHaveLength(1);
    expect(flagged[0].closest("tr")).toHaveTextContent("Unlogged done");
  });
});
