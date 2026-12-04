import type { TodayResponse } from "@job-tracker/shared";
import { api } from "./client";

export const todayApi = {
  get: (weekStart?: string) =>
    api.get<TodayResponse>(`/api/today${weekStart ? `?weekStart=${weekStart}` : ""}`),
};
