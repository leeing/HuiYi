import { apiClient } from "@/api/client";
import type {
  Highlight,
  HighlightCreateRequest,
  HighlightListResponse,
  HighlightUpdateRequest,
} from "@/api/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const HIGHLIGHTS_QUERY_KEY = (userId: string, bookId?: string) =>
  bookId
    ? (["highlights", userId, bookId] as const)
    : (["highlights", userId] as const);

export function useHighlights(userId: string, bookId?: string) {
  return useQuery({
    queryKey: HIGHLIGHTS_QUERY_KEY(userId, bookId),
    queryFn: () => {
      const params = new URLSearchParams({ user_id: userId });
      if (bookId) {
        params.set("book_id", bookId);
      }
      return apiClient<HighlightListResponse>(
        `/highlights?${params.toString()}`,
      );
    },
    enabled: userId.length > 0,
  });
}

export function useCreateHighlight(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: HighlightCreateRequest) =>
      apiClient<Highlight>("/highlights", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["highlights", userId] });
      queryClient.invalidateQueries({ queryKey: ["stats", userId] });
    },
  });
}

export interface UpdateHighlightVariables {
  id: string;
  data: HighlightUpdateRequest;
}

export function useUpdateHighlight(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: UpdateHighlightVariables) =>
      apiClient<Highlight>(`/highlights/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["highlights", userId] });
    },
  });
}

export function useDeleteHighlight(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiClient<{ message: string }>(`/highlights/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["highlights", userId] });
      queryClient.invalidateQueries({ queryKey: ["stats", userId] });
    },
  });
}
