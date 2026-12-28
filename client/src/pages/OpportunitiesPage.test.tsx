import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import type { OpportunitiesResponse, Opportunity } from "@job-tracker/shared";
import { OpportunitiesPage } from "./OpportunitiesPage";
import { opportunitiesApi } from "../api/opportunities";

vi.mock("../api/opportunities", () => ({
  opportunitiesApi: { list: vi.fn(), start: vi.fn(), setStatus: vi.fn(), add: vi.fn(), settings: vi.fn(), saveSettings: vi.fn(), importSwamp: vi.fn() },
}));

const opp = (over: Partial<Opportunity>): Opportunity => ({
  id: 1, url: "https://jobs.example/1", title: "Junior Web Developer", employer: "Good Org", excerpt: "Build things",
  sources: ["nonprofit"], duplicates: [], verdict: "open", verdictReason: "posted 3 days ago", httpStatus: 200,
  datePosted: null, validThrough: null, fit: "strong", fitReasons: ["junior level"], answers: null,
  summary: "Helps families find benefits.", score: 0.8, gate: null, scoredAt: null, status: "new",
  statusChangedAt: null, firstSeenAt: new Date().toISOString(), lastCheckedAt: new Date().toISOString(), ...over,
});

const response = (over: Partial<OpportunitiesResponse> = {}): OpportunitiesResponse => ({
  opportunities: [
    opp({}),
    opp({ id: 2, title: "Senior Engineer", fit: "rejected", fitReasons: ["too senior"], score: null }),
    opp({ id: 3, title: "Saved Role", status: "saved" }),
  ],
  status: { search: "claude", scoring: true, hint: null },
  lastRun: null,
  running: false,
  ...over,
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <OpportunitiesPage />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.mocked(opportunitiesApi.list).mockResolvedValue(response());
});

describe("OpportunitiesPage", () => {
  it("shows listings to look at, with score and summary, and counts per tab", async () => {
    renderPage();
    expect(await screen.findByText("Junior Web Developer")).toBeInTheDocument();
    expect(screen.getByText("80")).toBeInTheDocument();
    expect(screen.getByText("Helps families find benefits.")).toBeInTheDocument();
    expect(screen.queryByText("Senior Engineer")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Hidden/ })).toHaveTextContent("1");
    expect(screen.getByRole("tab", { name: /Saved/ })).toHaveTextContent("1");
  });

  it("dismisses a listing", async () => {
    vi.mocked(opportunitiesApi.setStatus).mockResolvedValue(opp({ status: "dismissed" }));
    renderPage();
    await screen.findByText("Junior Web Developer");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(opportunitiesApi.setStatus).toHaveBeenCalledWith(1, "dismissed");
    await waitFor(() => expect(screen.queryByText("Junior Web Developer")).not.toBeInTheDocument());
  });

  it("explains what to set up when nothing is configured", async () => {
    vi.mocked(opportunitiesApi.list).mockResolvedValue(
      response({ opportunities: [], status: { search: null, scoring: false, hint: "Add ANTHROPIC_API_KEY to .env" } })
    );
    renderPage();
    expect(await screen.findByText(/Add ANTHROPIC_API_KEY to .env/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search now" })).toBeDisabled();
    expect(screen.getByText("No listings yet.")).toBeInTheDocument();
  });

  it("starts a search", async () => {
    vi.mocked(opportunitiesApi.start).mockResolvedValue({ id: 9 });
    renderPage();
    await screen.findByText("Junior Web Developer");
    await userEvent.click(screen.getByRole("button", { name: "Search now" }));
    expect(opportunitiesApi.start).toHaveBeenCalledWith("search");
  });
});
