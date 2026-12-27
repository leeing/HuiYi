import { apiClient } from "@/api/client";
import type {
  ChatMessageListResponse,
  ChatRequest,
  ChatResponse,
  ChatSessionListResponse,
} from "@/api/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const CHAT_SESSIONS_QUERY_KEY = (userId: string, bookId?: string) =>
  bookId
    ? (["chat_sessions", userId, bookId] as const)
    : (["chat_sessions", userId] as const);

export const CHAT_MESSAGES_QUERY_KEY = (sessionId: string) =>
  ["chat_messages", sessionId] as const;

export function useChat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ChatRequest) =>
      apiClient<ChatResponse>("/chat", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_data, variables) => {
      if (variables.user_id) {
        queryClient.invalidateQueries({
          queryKey: ["chat_sessions", variables.user_id],
        });
      }
    },
  });
}

export function useChatSessions(userId: string, bookId?: string) {
  return useQuery({
    queryKey: CHAT_SESSIONS_QUERY_KEY(userId, bookId),
    queryFn: () => {
      const params = new URLSearchParams({ user_id: userId });
      if (bookId) {
        params.set("book_id", bookId);
      }
      return apiClient<ChatSessionListResponse>(
        `/chat/sessions?${params.toString()}`,
      );
    },
    enabled: userId.length > 0,
  });
}

export function useChatMessages(sessionId: string) {
  return useQuery({
    queryKey: CHAT_MESSAGES_QUERY_KEY(sessionId),
    queryFn: () =>
      apiClient<ChatMessageListResponse>(
        `/chat/sessions/${encodeURIComponent(sessionId)}/messages`,
      ),
    enabled: sessionId.length > 0,
  });
}

export function useDeleteChatSession(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) =>
      apiClient<{ message: string }>(
        `/chat/sessions/${encodeURIComponent(sessionId)}`,
        { method: "DELETE" },
      ),
    onSuccess: (_data, sessionId) => {
      queryClient.invalidateQueries({
        queryKey: ["chat_sessions", userId],
      });
      queryClient.removeQueries({
        queryKey: CHAT_MESSAGES_QUERY_KEY(sessionId),
      });
    },
  });
}
