import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Task } from "@job-tracker/shared";
import { TaskAttribution } from "./TaskAttribution";

const task = (over: Partial<Task> = {}): Task => ({
  id: 1,
  projectId: 1,
  title: "t",
  description: null,
  status: "todo",
  dueDate: null,
  createdBy: "Claude Code",
  sourceRef: null,
  prAutoLinkedAt: null,
  mergePromptDismissedAt: null,
  createdAt: "",
  updatedAt: "",
  ...over,
});

describe("TaskAttribution", () => {
  it("renders nothing for hand-made tasks", () => {
    const { container } = render(<TaskAttribution task={task({ createdBy: null })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("compact shows badge only", () => {
    render(<TaskAttribution task={task({ sourceRef: "feat/x" })} compact />);
    expect(screen.getByText("by Claude Code")).toBeInTheDocument();
    expect(screen.queryByText("feat/x")).not.toBeInTheDocument();
  });

  it("links URL source ref", () => {
    const url = "https://github.com/a/b/pull/3";
    render(<TaskAttribution task={task({ sourceRef: url })} />);
    expect(screen.getByText("Added by Claude Code")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: url })).toHaveAttribute("href", url);
  });

  it("shows branch source ref as code", () => {
    render(<TaskAttribution task={task({ sourceRef: "feat/x" })} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("feat/x").tagName).toBe("CODE");
  });
});
