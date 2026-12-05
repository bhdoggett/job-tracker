import type { PullRequestSummary } from "@job-tracker/shared";
import { api } from "./client";

export const pullRequestsApi = {
  forTask: (taskId: number) => api.get<(PullRequestSummary & { linkKind: "work" | "origin" })[]>(`/api/pull-requests?taskId=${taskId}`),
  link: (prId: number, taskId: number) => api.post<{ success: boolean }>(`/api/pull-requests/${prId}/link`, { taskId }),
  unlink: (prId: number, taskId: number) => api.delete<{ success: boolean }>(`/api/pull-requests/${prId}/link/${taskId}`),
  dismiss: (prId: number) => api.post<{ success: boolean }>(`/api/pull-requests/${prId}/dismiss`, {}),
};
