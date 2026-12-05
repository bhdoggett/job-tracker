import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { IntegrationStatus } from "@job-tracker/shared";
import { IntegrationsSection } from "./IntegrationsSection";
import { integrationsApi } from "../api/integrations";

vi.mock("../api/integrations", () => ({ integrationsApi: { status: vi.fn(), sync: vi.fn(), repos: vi.fn() } }));
const status = vi.mocked(integrationsApi.status);
const sync = vi.mocked(integrationsApi.sync);

const rows: IntegrationStatus[] = [
  { host: "github", connected: true, account: "Ben Doggett", lastSyncAt: new Date(Date.now() - 3 * 60_000).toISOString(), lastError: null, hint: null },
  { host: "bitbucket", connected: false, account: null, lastSyncAt: null, lastError: "Bitbucket rejected the API key", hint: "Set BITBUCKET_API_KEY in .env" },
];

beforeEach(() => {
  vi.resetAllMocks();
  status.mockResolvedValue(rows);
  sync.mockResolvedValue([]);
});

describe("IntegrationsSection", () => {
  it("shows each host's connection, hint, last sync and error", async () => {
    render(<IntegrationsSection />);
    expect(await screen.findByText("Connected as Ben Doggett")).toBeInTheDocument();
    expect(screen.getByText("Not connected")).toBeInTheDocument();
    expect(screen.getByText("Set BITBUCKET_API_KEY in .env")).toBeInTheDocument();
    expect(screen.getByText("Bitbucket rejected the API key")).toBeInTheDocument();
    expect(screen.getByText("Last synced 3 min ago")).toBeInTheDocument();
  });

  it("Refresh runs a sync, then reloads the status", async () => {
    render(<IntegrationsSection />);
    await screen.findByText("Connected as Ben Doggett");
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(status).toHaveBeenCalledTimes(2));
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync.mock.invocationCallOrder[0]).toBeLessThan(status.mock.invocationCallOrder[1]);
  });
});
