import { apiClient } from "@/api/client";
import type {
  BookContentResponse,
  CurrentBookResponse,
  ReadingActivityRequest,
  ReadingActivityResponse,
  UpdateCurrentBookRequest,
  UpdateCurrentBookResponse,
} from "@/api/types";
import { useMutation, useQuery } from "@tanstack/react-query";

export const BOOK_CONTENT_QUERY_KEY = (bookId: string) =>
  ["book_content", bookId] as const;

export const CURRENT_BOOK_QUERY_KEY = (userId: string) =>
  ["current_book", userId] as const;

export function useBookContent(bookId: string) {
  return useQuery({
    queryKey: BOOK_CONTENT_QUERY_KEY(bookId),
    queryFn: () =>
      apiClient<BookContentResponse>(
        `/book_content?book_id=${encodeURIComponent(bookId)}`,
      ),
    enabled: bookId.length > 0,
  });
}

export function useCurrentBook(userId: string) {
  return useQuery({
    queryKey: CURRENT_BOOK_QUERY_KEY(userId),
    queryFn: () =>
      apiClient<CurrentBookResponse>(
        `/current_book?user_id=${encodeURIComponent(userId)}`,
      ),
    enabled: userId.length > 0,
  });
}

export function useUpdateCurrentBook() {
  return useMutation({
    mutationFn: (payload: UpdateCurrentBookRequest) =>
      apiClient<UpdateCurrentBookResponse>("/update_current_book", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  });
}

export function useRecordReadingActivity() {
  return useMutation({
    mutationFn: (payload: ReadingActivityRequest) =>
      apiClient<ReadingActivityResponse>("/reading_activity", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  });
}
