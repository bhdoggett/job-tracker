import type { ActivityItem, GitHost } from "@job-tracker/shared";
import { api } from "./client";

export interface ActivityResponse {
  date: string;
  items: ActivityItem[];
  unavailable: GitHost[];
}

export const activityApi = {
  forDay: (date: string) => api.get<ActivityResponse>(`/api/activity?date=${date}`),
};
