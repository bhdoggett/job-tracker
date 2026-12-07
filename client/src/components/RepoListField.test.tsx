import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RepoListField, type RepoLinks } from "./RepoListField";
import { agentApi } from "../api/agent";
import { ApiError } from "../api/client";
import { integrationsApi } from "../api/integrations";

vi.mock("../api/integrations", () => ({ integrationsApi: { status: vi.fn(), sync: vi.fn(), repos: vi.fn() } }));
vi.mock("../api/agent", () => ({
  agentApi: { resolveFolder: vi.fn(), linkedProjects: vi.fn(), pickFolder: vi.fn() },
}));

const resolveFolder = vi.mocked(agentApi.resolveFolder);
const linkedProjects = vi.mocked(agentApi.linkedProjects);
const pickFolder = vi.mocked(agentApi.pickFolder);

function setup(value: RepoLinks = { repos: [], repoPaths: {}, repoHosts: {} }) {
  const onChange = vi.fn();
  render(<RepoListField projectId={7} value={value} onChange={onChange} />);
  return { onChange };
}

beforeEach(() => {
  vi.resetAllMocks();
  linkedProjects.mockResolvedValue([]);
  vi.mocked(integrationsApi.repos).mockResolvedValue([]);
});
afterEach(() => {
  delete window.jobz;
});

describe("RepoListField", () => {
  it("lists repos with their folder and removes one", async () => {
    const { onChange } = setup({ repos: ["a/b", "c/d"], repoPaths: { "a/b": "/code/b" }, repoHosts: { "a/b": "github" } });
    expect(screen.getByText("a/b")).toBeInTheDocument();
    expect(screen.getByText("/code/b")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove a/b" }));
    expect(onChange).toHaveBeenCalledWith({ repos: ["c/d"], repoPaths: {}, repoHosts: {} });
  });

  it("uses the backend folder picker outside Electron", async () => {
    pickFolder.mockResolvedValue({ path: "/code/site" });
    resolveFolder.mockResolvedValue({ repo: "acme/site", path: "/code/site", host: "github" });
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Add folder…" }));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ repos: ["acme/site"], repoPaths: { "acme/site": "/code/site" }, repoHosts: { "acme/site": "github" } })
    );
  });

  it("prefers the Electron picker when available", async () => {
    window.jobz = { pickFolder: vi.fn().mockResolvedValue(null) };
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Add folder…" }));
    expect(window.jobz.pickFolder).toHaveBeenCalled();
    expect(pickFolder).not.toHaveBeenCalled();
  });

  it("adds a picked folder's repo and path", async () => {
    window.jobz = { pickFolder: vi.fn().mockResolvedValue("/code/site") };
    resolveFolder.mockResolvedValue({ repo: "acme/site", path: "/code/site", host: "github" });
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Add folder…" }));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ repos: ["acme/site"], repoPaths: { "acme/site": "/code/site" }, repoHosts: { "acme/site": "github" } })
    );
  });

  it("does nothing when the picker is cancelled", async () => {
    window.jobz = { pickFolder: vi.fn().mockResolvedValue(null) };
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Add folder…" }));
    expect(resolveFolder).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows the server's error for a folder without a remote", async () => {
    window.jobz = { pickFolder: vi.fn().mockResolvedValue("/code/x") };
    resolveFolder.mockRejectedValue(new ApiError(400, "No origin remote in this folder"));
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Add folder…" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No origin remote in this folder");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("refuses a repo already linked to another project", async () => {
    linkedProjects.mockResolvedValue([{ id: 9, name: "Other Job", clientName: "X" }]);
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Add by URL" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Repo URL" }), "acme/site{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Already linked to Other Job");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("allows a repo already linked to this same project", async () => {
    linkedProjects.mockResolvedValue([{ id: 7, name: "This Job", clientName: "X" }]);
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Add by URL" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Repo URL" }), "acme/site{Enter}");
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ repos: ["acme/site"], repoPaths: {}, repoHosts: {} }));
  });

  it("normalizes a pasted GitHub page URL", async () => {
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Add by URL" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Repo URL" }),
      "https://github.com/Acme/Site/tree/main{Enter}"
    );
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ repos: ["acme/site"], repoPaths: {}, repoHosts: { "acme/site": "github" } }));
  });

  it("rejects an invalid URL without calling the server", async () => {
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Add by URL" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Repo URL" }), "job-tracker{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent('Enter "owner/name" or a GitHub or Bitbucket URL');
    expect(linkedProjects).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("ignores a repo already in the list", async () => {
    const { onChange } = setup({ repos: ["acme/site"], repoPaths: {}, repoHosts: {} });
    await userEvent.click(screen.getByRole("button", { name: "Add by URL" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Repo URL" }), "ACME/site{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("acme/site is already in the list");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows each repo's host, or that it's unknown", () => {
    setup({ repos: ["a/b", "c/d"], repoPaths: {}, repoHosts: { "a/b": "bitbucket" } });
    expect(screen.getByText("Bitbucket")).toBeInTheDocument();
    expect(screen.getByText("host unknown")).toBeInTheDocument();
  });

  it("adds a repo picked from the accounts with its host", async () => {
    vi.mocked(integrationsApi.repos).mockResolvedValue([{ host: "bitbucket", repo: "theotech/spfio-core", url: "u", private: true }]);
    const { onChange } = setup();
    await userEvent.type(screen.getByRole("combobox", { name: "Search your repos" }), "spfio");
    await userEvent.click(await screen.findByRole("option", { name: "theotech/spfio-core · Bitbucket" }));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ repos: ["theotech/spfio-core"], repoPaths: {}, repoHosts: { "theotech/spfio-core": "bitbucket" } })
    );
  });

  it("records the host of a pasted Bitbucket URL", async () => {
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Add by URL" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Repo URL" }), "https://bitbucket.org/theotech/spfio-core{Enter}");
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ repos: ["theotech/spfio-core"], repoPaths: {}, repoHosts: { "theotech/spfio-core": "bitbucket" } })
    );
  });
});
