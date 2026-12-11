import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PullRequestSummary, Task, TaskWithProject } from "@job-tracker/shared";
import { PrCard } from "./PrCard";
import { tasksApi } from "../../api/tasks";
import { pullRequestsApi } from "../../api/pull-requests";
import { timeEntriesApi } from "../../api/time-entries";

vi.mock("../../api/tasks", () => ({ tasksApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), keepOpen: vi.fn() } }));
vi.mock("../../api/pull-requests", () => ({ pullRequestsApi: { forTask: vi.fn(), link: vi.fn(), unlink: vi.fn(), dismiss: vi.fn() } }));
vi.mock("../../api/time-entries", () => ({ timeEntriesApi: { list: vi.fn() } }));

const pr: PullRequestSummary = {
  id: 11, host: "bitbucket", repo: "theotech/spfio-core", number: 1557, title: "Program tab feedback", url: "https://bb/1557",
  state: "open", authorIsMe: true, approvedByMe: false, sourceBranch: "feat/x", closedAt: null, updatedAt: "", projectId: 3, projectName: "Spfio",
};
const task = (id: number, title: string, over: Partial<Task> = {}): Task => ({
  id, projectId: 3, title, description: null, status: "todo", dueDate: null, createdBy: null, sourceRef: null,
  prAutoLinkedAt: null, mergePromptDismissedAt: null, createdAt: "", updatedAt: "", ...over,
});
const merged = { ...task(5, "Ship save doc"), projectName: "Spfio", pullRequests: [{ ...pr, id: 12, number: 1544, state: "merged" as const }] } as TaskWithProject & { pullRequests: PullRequestSummary[] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(timeEntriesApi.list).mockResolvedValue([]);
  vi.mocked(pullRequestsApi.forTask).mockResolvedValue([]);
  vi.mocked(pullRequestsApi.link).mockResolvedValue({ success: true });
});

const setup = (props: Partial<React.ComponentProps<typeof PrCard>> = {}) => {
  const onChanged = vi.fn();
  const r = render(<PrCard unlinkedPrs={[pr]} mergedOpenTasks={[merged]} onChanged={onChanged} {...props} />);
  return { onChanged, ...r };
};

describe("PrCard", () => {
  it("renders nothing when there is nothing to show", () => {
    const { container } = setup({ unlinkedPrs: [], mergedOpenTasks: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it("lists an unlinked PR with a link to it", () => {
    setup();
    expect(screen.getByRole("region", { name: "Pull requests" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /spfio-core #1557 Program tab feedback/ });
    expect(link).toHaveAttribute("href", "https://bb/1557");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("+ Add task creates a task titled after the PR in its project and links it", async () => {
    vi.mocked(tasksApi.create).mockResolvedValue(task(40, "Program tab feedback"));
    const { onChanged } = setup();
    await userEvent.click(screen.getByRole("button", { name: "+ Add task" }));
    expect(screen.getByLabelText("Title")).toHaveValue("Program tab feedback");
    await userEvent.click(screen.getByRole("button", { name: "Add Task" }));
    await waitFor(() => expect(pullRequestsApi.link).toHaveBeenCalledWith(11, 40));
    expect(tasksApi.create).toHaveBeenCalledWith(expect.objectContaining({ title: "Program tab feedback", projectId: 3 }));
    expect(onChanged).toHaveBeenCalled();
  });

  it("Link to existing links the chosen open task", async () => {
    vi.mocked(tasksApi.list).mockResolvedValue([task(7, "Program tab work"), task(8, "Done one", { status: "done" })]);
    const { onChanged } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Link to existing" }));
    await waitFor(() => expect(tasksApi.list).toHaveBeenCalledWith({ projectId: 3 }));
    await userEvent.type(screen.getByRole("combobox", { name: "Task" }), "Program");
    expect(screen.queryByRole("option", { name: "Done one" })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("option", { name: "Program tab work" }));
    await waitFor(() => expect(pullRequestsApi.link).toHaveBeenCalledWith(11, 7));
    expect(onChanged).toHaveBeenCalled();
  });

  it("Dismiss hides the PR", async () => {
    vi.mocked(pullRequestsApi.dismiss).mockResolvedValue({ success: true });
    const { onChanged } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(pullRequestsApi.dismiss).toHaveBeenCalledWith(11);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("offers Mark done and Keep open for a task whose PRs merged", async () => {
    vi.mocked(timeEntriesApi.list).mockResolvedValue([{ id: 1, durationMin: 60 } as never]);
    vi.mocked(tasksApi.update).mockResolvedValue(task(5, "Ship save doc", { status: "done" }));
    vi.mocked(tasksApi.keepOpen).mockResolvedValue(task(5, "Ship save doc"));
    const { onChanged } = setup();
    expect(screen.getByText("Ship save doc")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mark done" }));
    expect(tasksApi.update).toHaveBeenCalledWith(5, { status: "done" });
    await userEvent.click(screen.getByRole("button", { name: "Keep open" }));
    expect(tasksApi.keepOpen).toHaveBeenCalledWith(5);
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(2));
  });

  it("opens the task with the no-time warning when a task marked done is in no time entry", async () => {
    vi.mocked(tasksApi.update).mockResolvedValue(task(5, "Ship save doc", { status: "done" }));
    const { onChanged } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Mark done" }));
    expect(await screen.findByRole("dialog", { name: "Ship save doc" })).toBeInTheDocument();
    expect(await screen.findByText("This task is done but isn't in any time entry.")).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "×" }));
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  describe("sorting", () => {
    const prs: PullRequestSummary[] = [
      { ...pr, id: 21, repo: "acme/web", number: 3, title: "Newest web" },
      { ...pr, id: 22, repo: "acme/api", number: 8, title: "Middle api" },
      { ...pr, id: 23, repo: "acme/web", number: 1, title: "Oldest web" },
    ];
    const order = () =>
      screen.getAllByRole("link").map((a) => a.textContent?.replace(/\s+/g, " ").trim());

    // Node 26 leaves localStorage undefined under jsdom, so give each test a fresh in-memory one.
    beforeEach(() => {
      const store = new Map<string, string>();
      vi.stubGlobal("localStorage", {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
        clear: () => store.clear(),
      });
    });
    afterEach(() => vi.unstubAllGlobals());

    it("keeps the most recently updated order by default", () => {
      setup({ unlinkedPrs: prs, mergedOpenTasks: [] });
      expect(order()).toEqual(["web #3 Newest web", "api #8 Middle api", "web #1 Oldest web"]);
    });

    it("sorts by repo from the menu next to the title, and remembers it", async () => {
      const { unmount } = setup({ unlinkedPrs: prs, mergedOpenTasks: [] });
      await userEvent.click(screen.getByRole("button", { name: "Sort pull requests" }));
      await userEvent.click(screen.getByRole("menuitemradio", { name: "Repo" }));
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      expect(order()).toEqual(["api #8 Middle api", "web #3 Newest web", "web #1 Oldest web"]);

      unmount();
      setup({ unlinkedPrs: prs, mergedOpenTasks: [] });
      expect(order()).toEqual(["api #8 Middle api", "web #3 Newest web", "web #1 Oldest web"]);
      await userEvent.click(screen.getByRole("button", { name: "Sort pull requests" }));
      expect(screen.getByRole("menuitemradio", { name: "Repo" })).toHaveAttribute("aria-checked", "true");
    });

    it("closes the menu on Escape", async () => {
      setup({ unlinkedPrs: prs, mergedOpenTasks: [] });
      await userEvent.click(screen.getByRole("button", { name: "Sort pull requests" }));
      expect(screen.getByRole("menu")).toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });
});
