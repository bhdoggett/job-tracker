import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { Task, TimeEntry } from "@job-tracker/shared";
import { LogTimeModal } from "./LogTimeModal";
import { projectsApi } from "../api/projects";
import { tasksApi } from "../api/tasks";

vi.mock("../api/projects", () => ({ projectsApi: { list: vi.fn() } }));
vi.mock("../api/tasks", () => ({ tasksApi: { list: vi.fn(), update: vi.fn(), create: vi.fn() } }));
vi.mock("../api/time-entries", () => ({ timeEntriesApi: { create: vi.fn(), update: vi.fn(), delete: vi.fn() } }));

const task = (id: number, title: string) => ({ id, projectId: 3, title, status: "done" }) as Task;

const entry = {
  id: 7, projectId: 3, taskId: 1, taskIds: [1, 2], startedAt: "2026-12-28T00:00:00.000Z",
  endedAt: null, durationMin: 240, notes: null, createdAt: "", updatedAt: "",
} as TimeEntry;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(projectsApi.list).mockResolvedValue([]);
  vi.mocked(tasksApi.list).mockResolvedValue([
    task(1, "Let PowerPoint song import reuse the same source file"),
    task(2, "Ignore punctuation when PCO import matches song titles"),
  ]);
});

describe("LogTimeModal entry details", () => {
  it("lists each task of the entry as its own item", async () => {
    render(<LogTimeModal projectId={3} existingEntry={entry} onClose={vi.fn()} onSaved={vi.fn()} />);
    const list = await screen.findByRole("list");
    const items = within(list).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual([
      "Let PowerPoint song import reuse the same source file",
      "Ignore punctuation when PCO import matches song titles",
    ]);
  });
});
