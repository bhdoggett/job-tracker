import type {
  OpportunitiesResponse,
  Opportunity,
  OpportunityQuery,
  OpportunityRun,
  OpportunitySettings,
  OpportunityStatus,
} from "@job-tracker/shared";
import { api } from "./client";

export type SettingsInput = Omit<OpportunitySettings, "updatedAt">;

export interface SwampImport {
  queries: OpportunityQuery[];
  candidate: string | null;
  priorities: string | null;
  location: string | null;
}

export const opportunitiesApi = {
  list: () => api.get<OpportunitiesResponse>("/api/opportunities"),
  runs: () => api.get<OpportunityRun[]>("/api/opportunities/runs"),
  start: (mode: "search" | "recheck" | "rescore") => api.post<{ id: number }>("/api/opportunities/runs", { mode }),
  add: (url: string) => api.post<Opportunity>("/api/opportunities", { url }),
  setStatus: (id: number, status: OpportunityStatus) =>
    api.patch<Opportunity>(`/api/opportunities/${id}`, { status }),
  settings: () => api.get<OpportunitySettings>("/api/opportunities/settings"),
  saveSettings: (s: SettingsInput) => api.put<OpportunitySettings>("/api/opportunities/settings", s),
  importSwamp: (path?: string) => api.post<SwampImport>("/api/opportunities/settings/import-swamp", { path }),
};
