import type { GitHost, Project } from "@job-tracker/shared";
import { api, ApiError } from "./client";

type ProjectRef = Pick<Project, "id" | "name" | "clientName">;

export const agentApi = {
  /** Folder path -> owner/name from its origin remote. Throws ApiError with a readable message. */
  resolveFolder: (path: string) =>
    api.post<{ repo: string; path: string; host: GitHost | null }>("/api/agent/resolve-folder", { path }),

  /** Opens the native folder dialog via the local backend (used outside Electron). Null path = cancelled. */
  pickFolder: () => api.post<{ path: string | null }>("/api/agent/pick-folder", {}),

  /** Projects a repo is linked to (empty when unlinked). */
  linkedProjects: async (repo: string): Promise<ProjectRef[]> => {
    try {
      const res = await api.get<{ project: ProjectRef }>(
        `/api/agent/projects?repo=${encodeURIComponent(repo)}`
      );
      return [res.project];
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return [];
      if (err instanceof ApiError && err.status === 409) {
        const body = err.body as { projects?: ProjectRef[] } | undefined;
        return body?.projects ?? [];
      }
      throw err;
    }
  },
};
