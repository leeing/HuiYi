import { apiClient } from "@/api/client";
import type { ReadingStats } from "@/api/types";
import { useQuery } from "@tanstack/react-query";

export const STATS_QUERY_KEY = (userId: string, year?: number) =>
  ["stats", userId, year ?? null] as const;

export function useStats(userId: string, year?: number) {
  const params = new URLSearchParams({ user_id: userId });
  if (year !== undefined) {
    params.set("year", String(year));
  }
  return useQuery({
    queryKey: STATS_QUERY_KEY(userId, year),
    queryFn: () => apiClient<ReadingStats>(`/stats?${params.toString()}`),
    enabled: userId.length > 0,
  });
}
