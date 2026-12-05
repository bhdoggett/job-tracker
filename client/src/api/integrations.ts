import type { GitHost, HostRepo, IntegrationStatus } from "@job-tracker/shared";
import { api } from "./client";

export interface SyncResult {
  host: GitHost;
  ok: boolean;
  error: string | null;
  prs: number;
}

export const integrationsApi = {
  status: () => api.get<IntegrationStatus[]>("/api/integrations/status"),
  sync: () => api.post<SyncResult[]>("/api/integrations/sync", {}),
  repos: (q: string) => api.get<HostRepo[]>(`/api/integrations/repos?q=${encodeURIComponent(q)}`),
};
