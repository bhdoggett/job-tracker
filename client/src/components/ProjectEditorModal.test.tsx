import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Project } from "@job-tracker/shared";
import { ProjectEditorModal } from "./ProjectEditorModal";
import { projectsApi } from "../api/projects";
import { agentApi } from "../api/agent";
import { integrationsApi } from "../api/integrations";

vi.mock("../api/projects", () => ({
  projectsApi: { create: vi.fn(), update: vi.fn() },
}));
vi.mock("../api/integrations", () => ({ integrationsApi: { status: vi.fn(), sync: vi.fn(), repos: vi.fn() } }));
vi.mock("../api/agent", () => ({
  agentApi: { resolveFolder: vi.fn(), linkedProjects: vi.fn(), pickFolder: vi.fn() },
}));

const create = vi.mocked(projectsApi.create);
const update = vi.mocked(projectsApi.update);

const existing = {
  id: 7,
  name: "Site",
  hasClient: true,
  clientName: "Acme",
  description: "",
  status: "active",
  rateType: "hourly",
  rate: "100",
  startDate: "2026-01-01",
  autoInvoiceEnabled: false,
  autoInvoiceFrequencyDays: 14,
  repos: ["acme/site"],
  repoPaths: {},
  repoHosts: { "acme/site": "github" },
} as unknown as Project;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(agentApi.linkedProjects).mockResolvedValue([]);
  vi.mocked(integrationsApi.repos).mockResolvedValue([]);
});

describe("ProjectEditorModal", () => {
  it("creates a project with repos linked from the start", async () => {
    vi.mocked(agentApi.pickFolder).mockResolvedValue({ path: "/code/app" });
    vi.mocked(agentApi.resolveFolder).mockResolvedValue({ repo: "acme/app", path: "/code/app", host: "github" });
    create.mockImplementation(async (data) => ({ ...existing, ...data, id: 9 }) as Project);
    const onSaved = vi.fn();
    render(<ProjectEditorModal onClose={vi.fn()} onSaved={onSaved} />);

    expect(screen.getByRole("dialog", { name: "New Project" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete Project" })).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Project Name"), "App");
    await userEvent.click(screen.getByRole("button", { name: "Add folder…" }));
    await screen.findByText("acme/app");
    await userEvent.type(screen.getByLabelText("Client Name"), "Acme");
    await userEvent.type(screen.getByLabelText("Rate ($)"), "90");
    await userEvent.click(screen.getByRole("button", { name: "Create Project" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "App",
        repos: ["acme/app"],
        repoPaths: { "acme/app": "/code/app" },
        repoHosts: { "acme/app": "github" },
      })
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("edits an existing project and offers delete", async () => {
    update.mockImplementation(async (_id, data) => ({ ...existing, ...data }) as Project);
    const onSaved = vi.fn();
    const onDelete = vi.fn();
    render(<ProjectEditorModal project={existing} onClose={vi.fn()} onSaved={onSaved} onDelete={onDelete} />);

    expect(screen.getByRole("dialog", { name: "Edit Project" })).toBeInTheDocument();
    expect(screen.getByText("acme/site")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete Project" }));
    expect(onDelete).toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith(7, expect.objectContaining({ name: "Site", repos: ["acme/site"] }));
  });

  it("opts a project in to monthly progress reports", async () => {
    update.mockImplementation(async (_id, data) => ({ ...existing, ...data }) as Project);
    render(<ProjectEditorModal project={existing} onClose={vi.fn()} onSaved={vi.fn()} />);
    const box = screen.getByRole("checkbox", { name: /Monthly progress report/ });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(7, expect.objectContaining({ progressReport: true })));
  });
});
