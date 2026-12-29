import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import type { MonthlyReport, Project, ReportMetrics } from "@job-tracker/shared";
import { ProgressPage } from "./ProgressPage";
import { projectsApi } from "../api/projects";
import { progressApi } from "../api/progress";
import { localToday } from "../lib/localDate";

vi.mock("../api/projects", () => ({ projectsApi: { list: vi.fn() } }));
vi.mock("../api/progress", () => ({
  progressApi: { list: vi.fn(), generate: vi.fn(), logs: vi.fn(), addLog: vi.fn(), deleteLog: vi.fn() },
}));

const project = { id: 3, name: "Spfio: Ongoing", status: "active", progressReport: true } as Project;
const metrics = {
  prsOpened: 18, prsMerged: null, prsDeclined: null, reviewerComments: 54, commentsPerPr: 3, topPr: null, prsOver15Comments: null,
  myReplies: null, claudeTaggedShare: 0.6, linesAdded: 100, testLinesAdded: 53, testShare: 0.53, hours: 80,
  teammatePrsRead: 0, weeksWithTeammateRead: 0, bugsWithoutAi: 0, unfetchedPrs: null, skippedRepos: [],
} as ReportMetrics;
const report = (month: string, summaryMd: string): MonthlyReport => ({
  id: 1, projectId: 3, month, source: "seed", metrics, themes: null, themesError: null, narrative: null, summaryMd, generatedAt: "2026-12-15T00:00:00Z",
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(projectsApi.list).mockResolvedValue([project, { ...project, id: 4, name: "Off", progressReport: false }]);
  vi.mocked(progressApi.list).mockResolvedValue([report("2026-11-01", "# Progress report: November 2026"), report("2026-12-01", "# Progress report: December 2026")]);
  vi.mocked(progressApi.logs).mockResolvedValue([]);
});

const renderPage = () => render(<MemoryRouter><ProgressPage /></MemoryRouter>);

describe("ProgressPage", () => {
  it("points to the project editor when no project is opted in", async () => {
    vi.mocked(projectsApi.list).mockResolvedValue([{ ...project, progressReport: false }]);
    renderPage();
    expect(await screen.findByText(/No project has monthly progress reports on/)).toBeInTheDocument();
    expect(progressApi.list).not.toHaveBeenCalled();
  });

  it("shows charts and the latest report", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Progress report: December 2026" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Pull requests" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Test share of lines added" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Goal 1 themes by period" })).toBeInTheDocument();
    expect(progressApi.list).toHaveBeenCalledWith(3);
    expect(screen.queryByRole("option", { name: "Off" })).toBeNull();
  });

  it("generates last month on demand", async () => {
    vi.mocked(progressApi.generate).mockResolvedValue({ ...report("2026-11-01", "# Progress report: November 2026"), source: "generated" });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Generate now" }));
    expect(progressApi.generate).toHaveBeenCalledWith(3, undefined);
    expect(await screen.findByText("Built the November 2026 report.")).toBeInTheDocument();
  });

  it("shows a generate error", async () => {
    vi.mocked(progressApi.generate).mockRejectedValue(new Error("Progress reports are off for this project"));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Generate now" }));
    expect(await screen.findByText("Progress reports are off for this project")).toBeInTheDocument();
  });

  it("logs a teammate PR read", async () => {
    vi.mocked(progressApi.addLog).mockImplementation(async (body) => ({ ...body, id: 5, createdAt: "", note: body.note ?? null, url: body.url ?? null }));
    renderPage();
    await screen.findByRole("heading", { name: "Progress report: December 2026" });
    await userEvent.type(screen.getByLabelText("Note"), "Read a teammate's caption PR");
    await userEvent.click(screen.getByRole("button", { name: "Log it" }));
    await waitFor(() => expect(progressApi.addLog).toHaveBeenCalledWith({
      projectId: 3, kind: "read_teammate_pr", loggedOn: localToday(), note: "Read a teammate's caption PR", url: null,
    }));
    expect(await screen.findByText("Read a teammate's caption PR")).toBeInTheDocument();
  });

  it("tables the other themes by period", async () => {
    const themes = { basis: "period" as const, model: null, counts: { wrong_layer: 9, naming: 3 }, quotes: [], aiInventionFlags: [], selfReviewAsks: [], goalsNote: "" };
    vi.mocked(progressApi.list).mockResolvedValue([{ ...report("2026-11-01", "# Progress report: November 2026"), themes }]);
    renderPage();
    const table = await screen.findByRole("table", { name: "Other themes by period" });
    const row = within(table).getByRole("row", { name: /naming/ });
    expect(within(row).getByText("3")).toBeInTheDocument();
    expect(within(table).queryByRole("row", { name: /wrong_layer/ })).toBeNull();
  });
});
