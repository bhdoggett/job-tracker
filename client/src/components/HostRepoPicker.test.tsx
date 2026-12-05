import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HostRepoPicker } from "./HostRepoPicker";
import { integrationsApi } from "../api/integrations";

vi.mock("../api/integrations", () => ({ integrationsApi: { status: vi.fn(), sync: vi.fn(), repos: vi.fn() } }));
const repos = vi.mocked(integrationsApi.repos);

const core = { host: "bitbucket" as const, repo: "theotech/spfio-core", url: "u", private: true };
const jobz = { host: "github" as const, repo: "bhdoggett/job-tracker", url: "u", private: false };

beforeEach(() => {
  vi.resetAllMocks();
  repos.mockImplementation(async (q: string) => [core, jobz].filter((r) => r.repo.includes(q)));
});

describe("HostRepoPicker", () => {
  it("searches the accounts' repos and labels each with its host", async () => {
    render(<HostRepoPicker onPick={vi.fn()} />);
    await userEvent.type(screen.getByRole("combobox", { name: "Search your repos" }), "spfio");
    expect(await screen.findByRole("option", { name: "theotech/spfio-core · Bitbucket" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /job-tracker/ })).not.toBeInTheDocument();
    await waitFor(() => expect(repos).toHaveBeenLastCalledWith("spfio"));
  });

  it("calls onPick with the picked repo", async () => {
    const onPick = vi.fn();
    render(<HostRepoPicker onPick={onPick} />);
    await userEvent.type(screen.getByRole("combobox", { name: "Search your repos" }), "job");
    await userEvent.click(await screen.findByRole("option", { name: "bhdoggett/job-tracker · GitHub" }));
    expect(onPick).toHaveBeenCalledWith(jobz);
  });

  it("says when nothing matches", async () => {
    render(<HostRepoPicker onPick={vi.fn()} />);
    await userEvent.type(screen.getByRole("combobox", { name: "Search your repos" }), "zzz");
    expect(await screen.findByText("No matching repos")).toBeInTheDocument();
  });
});
