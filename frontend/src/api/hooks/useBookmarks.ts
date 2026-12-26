import { apiClient } from "@/api/client";
import type {
  Bookmark,
  BookmarkCreateRequest,
  BookmarkListResponse,
} from "@/api/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const BOOKMARKS_QUERY_KEY = (userId: string, bookId: string) =>
  ["bookmarks", userId, bookId] as const;

export function useBookmarks(userId: string, bookId: string) {
  return useQuery({
    queryKey: BOOKMARKS_QUERY_KEY(userId, bookId),
    queryFn: () => {
      const params = new URLSearchParams({
        user_id: userId,
        book_id: bookId,
      });
      return apiClient<BookmarkListResponse>(`/bookmarks?${params.toString()}`);
    },
    enabled: userId.length > 0 && bookId.length > 0,
  });
}

export interface ToggleBookmarkVariables {
  pageIndex: number;
  chapterTitle?: string;
  excerpt?: string;
  existingBookmark?: Bookmark | null;
}

export type ToggleBookmarkResult =
  | { action: "created"; bookmark: Bookmark }
  | { action: "deleted" };

export function useToggleBookmark(userId: string, bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      pageIndex,
      chapterTitle,
      excerpt,
      existingBookmark,
    }: ToggleBookmarkVariables): Promise<ToggleBookmarkResult> => {
      if (existingBookmark) {
        await apiClient<{ message: string }>(
          `/bookmarks/${encodeURIComponent(existingBookmark.id)}`,
          { method: "DELETE" },
        );
        return { action: "deleted" };
      }

      const payload: BookmarkCreateRequest = {
        user_id: userId,
        book_id: bookId,
        page_index: pageIndex,
        ...(chapterTitle !== undefined ? { chapter_title: chapterTitle } : {}),
        ...(excerpt !== undefined ? { excerpt } : {}),
      };
      const bookmark = await apiClient<Bookmark>("/bookmarks", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { action: "created", bookmark };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: BOOKMARKS_QUERY_KEY(userId, bookId),
      });
    },
  });
}

export function useDeleteBookmark(userId: string, bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookmarkId: string) =>
      apiClient<{ message: string }>(
        `/bookmarks/${encodeURIComponent(bookmarkId)}`,
        { method: "DELETE" },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: BOOKMARKS_QUERY_KEY(userId, bookId),
      });
    },
  });
}
