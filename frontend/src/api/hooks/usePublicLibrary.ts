import { apiClient } from "@/api/client";
import { BOOKS_QUERY_KEY } from "@/api/hooks/useBooks";
import type { AddPublicBookResponse, PublicLibraryResponse } from "@/api/types";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

export const PUBLIC_LIBRARY_QUERY_KEY = (
  userId: string,
  category?: string,
  q?: string,
) => ["publicLibrary", userId, category ?? "", q ?? ""] as const;

export function usePublicLibrary(
  userId: string,
  category?: string,
  q?: string,
) {
  const normalizedCategory =
    category && category !== "全部" ? category.trim() : "";
  const normalizedQuery = q ? q.trim() : "";

  return useQuery({
    queryKey: PUBLIC_LIBRARY_QUERY_KEY(
      userId,
      normalizedCategory,
      normalizedQuery,
    ),
    queryFn: () => {
      const params = new URLSearchParams();
      if (userId) params.set("user_id", userId);
      if (normalizedCategory) params.set("category", normalizedCategory);
      if (normalizedQuery) params.set("q", normalizedQuery);
      const qs = params.toString();
      return apiClient<PublicLibraryResponse>(
        qs ? `/public_library?${qs}` : "/public_library",
      );
    },
    placeholderData: keepPreviousData,
  });
}

export function useAddPublicBook(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (slug: string) =>
      apiClient<AddPublicBookResponse>(
        `/public_library/${encodeURIComponent(slug)}/add`,
        {
          method: "POST",
          body: JSON.stringify({ user_id: userId }),
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["publicLibrary"] });
      void queryClient.invalidateQueries({ queryKey: BOOKS_QUERY_KEY(userId) });
    },
  });
}
