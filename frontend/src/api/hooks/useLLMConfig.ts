import { apiClient } from "@/api/client";
import type {
  LLMConfig,
  LLMConfigUpdateRequest,
  LLMTestRequest,
  LLMTestResponse,
} from "@/api/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const LLM_CONFIG_QUERY_KEY = (userId: string) =>
  ["llm-config", userId] as const;

export function useLLMConfig(userId: string) {
  const params = new URLSearchParams({ user_id: userId });
  return useQuery({
    queryKey: LLM_CONFIG_QUERY_KEY(userId),
    queryFn: () => apiClient<LLMConfig>(`/llm_config?${params.toString()}`),
    enabled: userId.length > 0,
  });
}

export function useUpdateLLMConfig(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: Omit<LLMConfigUpdateRequest, "user_id">) =>
      apiClient<LLMConfig>("/llm_config", {
        method: "PUT",
        body: JSON.stringify({ ...payload, user_id: userId }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: LLM_CONFIG_QUERY_KEY(userId),
      });
    },
  });
}

export function useTestLLMConfig() {
  return useMutation({
    mutationFn: (payload: LLMTestRequest) =>
      apiClient<LLMTestResponse>("/llm_config/test", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  });
}
