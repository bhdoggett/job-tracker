import type { TimeEntry } from "@job-tracker/shared";
import { api } from "./client";

export const timeEntriesApi = {
  list: (params?: { projectId?: number; taskId?: number; from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.projectId) qs.set("projectId", String(params.projectId));
    if (params?.taskId) qs.set("taskId", String(params.taskId));
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    const q = qs.toString();
    return api.get<TimeEntry[]>(`/api/time-entries${q ? `?${q}` : ""}`);
  },
  get: (id: number) => api.get<TimeEntry>(`/api/time-entries/${id}`),
  create: (data: Partial<TimeEntry>) =>
    api.post<TimeEntry>("/api/time-entries", data),
  update: (id: number, data: Partial<TimeEntry>) =>
    api.patch<TimeEntry>(`/api/time-entries/${id}`, data),
  /** Adds one task to an entry without changing its hours or other tasks. */
  addTask: (id: number, taskId: number) =>
    api.post<{ success: boolean }>(`/api/time-entries/${id}/tasks`, { taskId }),
  delete: (id: number) =>
    api.delete<{ success: boolean }>(`/api/time-entries/${id}`),
};
