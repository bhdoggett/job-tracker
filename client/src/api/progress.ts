import type { MonthlyReport, ProgressLog } from "@job-tracker/shared";
import { api } from "./client";

export const progressApi = {
  list: (projectId: number) => api.get<MonthlyReport[]>(`/api/progress-reports?projectId=${projectId}`),
  /** Builds (or rebuilds) a month; the backend defaults to last month. */
  generate: (projectId: number, month?: string) => api.post<MonthlyReport>("/api/progress-reports/generate", { projectId, month }),
  logs: (projectId: number) => api.get<ProgressLog[]>(`/api/progress-logs?projectId=${projectId}`),
  addLog: (body: Omit<ProgressLog, "id" | "createdAt">) => api.post<ProgressLog>("/api/progress-logs", body),
  deleteLog: (id: number) => api.delete<{ success: boolean }>(`/api/progress-logs/${id}`),
};
