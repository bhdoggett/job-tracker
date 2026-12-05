import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HostRepoPicker } from "./HostRepoPicker";
import { integrationsApi } from "../api/integrations";

vi.mock("../api/integrations", () => ({ integrationsApi: { status: vi.fn(), sync: vi.fn(), repos: vi.fn() } }));
const repos = vi.mocked(integrationsApi.repos);

const core = { host: "bitbucket" as const, repo: "theotech/spfio-core", url: "u", private: true };
const audience = { host: "bitbucket" as const, repo: "theotech/spfio-audience", url: "u", private: true };
const jobz = { host: "github" as const, repo: "bhdoggett/job-tracker", url: "u", private: false };

beforeEach(() => {
  vi.resetAllMocks();
  repos.mockResolvedValue([jobz, audience, core]);
});

describe("HostRepoPicker", () => {
  it("lists every repo from the accounts when opened, labelled with its host", async () => {
    render(<HostRepoPicker onPick={vi.fn()} />);
    await waitFor(() => expect(repos).toHaveBeenCalledWith(""));
    await userEvent.click(screen.getByRole("button", { name: "Show your repos" }));
    expect(await screen.findByRole("option", { name: "theotech/spfio-core · Bitbucket" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "theotech/spfio-audience · Bitbucket" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "bhdoggett/job-tracker · GitHub" })).toBeInTheDocument();
    expect(repos).toHaveBeenCalledTimes(1);
  });

  it("filters as you type", async () => {
    render(<HostRepoPicker onPick={vi.fn()} />);
    await waitFor(() => expect(repos).toHaveBeenCalled());
    await userEvent.type(screen.getByRole("combobox", { name: "Search your repos" }), "core");
    expect(await screen.findByRole("option", { name: "theotech/spfio-core · Bitbucket" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /job-tracker/ })).not.toBeInTheDocument();
  });

  it("leaves out repos already linked", async () => {
    render(<HostRepoPicker onPick={vi.fn()} exclude={["theotech/spfio-core"]} />);
    await waitFor(() => expect(repos).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "Show your repos" }));
    expect(await screen.findByRole("option", { name: "theotech/spfio-audience · Bitbucket" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /spfio-core/ })).not.toBeInTheDocument();
  });

  it("calls onPick with the picked repo", async () => {
    const onPick = vi.fn();
    render(<HostRepoPicker onPick={onPick} />);
    await waitFor(() => expect(repos).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "Show your repos" }));
    await userEvent.click(await screen.findByRole("option", { name: "bhdoggett/job-tracker · GitHub" }));
    expect(onPick).toHaveBeenCalledWith(jobz);
  });

  it("says when nothing matches", async () => {
    render(<HostRepoPicker onPick={vi.fn()} />);
    await waitFor(() => expect(repos).toHaveBeenCalled());
    await userEvent.type(screen.getByRole("combobox", { name: "Search your repos" }), "zzz");
    expect(await screen.findByText("No matching repos")).toBeInTheDocument();
  });

  it("says when the repos couldn't be loaded", async () => {
    repos.mockRejectedValue(new Error("down"));
    render(<HostRepoPicker onPick={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Show your repos" }));
    expect(await screen.findByText("Couldn't load your repos. Check Integrations on Profile.")).toBeInTheDocument();
  });
});
