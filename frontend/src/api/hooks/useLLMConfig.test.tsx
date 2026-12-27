import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http } from "msw";
import type React from "react";
import { describe, expect, it } from "vitest";
import {
  useLLMConfig,
  useTestLLMConfig,
  useUpdateLLMConfig,
} from "./useLLMConfig";

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

describe("useLLMConfig", () => {
  it("fetches LLM config for a user", async () => {
    let seenUserId: string | null = null;
    server.use(
      http.get("/api/llm_config", ({ request }) => {
        seenUserId = new URL(request.url).searchParams.get("user_id");
        return Response.json({
          provider: "deepseek",
          base_url: "https://api.deepseek.com/v1",
          api_key_masked: "sk-****1234",
          has_api_key: true,
          has_server_default_key: false,
          model: "deepseek-chat",
          persona: "scholar",
          custom_system_prompt: "",
          providers: [],
          personas: [],
        });
      }),
    );

    const { result } = renderHook(() => useLLMConfig("u-1"), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(seenUserId).toBe("u-1");
    expect(result.current.data?.provider).toBe("deepseek");
    expect(result.current.data?.has_api_key).toBe(true);
  });

  it("does not fetch when userId is empty", () => {
    const { result } = renderHook(() => useLLMConfig(""), {
      wrapper: makeWrapper(),
    });
    expect(result.current.fetchStatus).toBe("idle");
  });
});

describe("useUpdateLLMConfig", () => {
  it("sends PUT /api/llm_config with user_id merged", async () => {
    let bodySeen: Record<string, unknown> | null = null;
    server.use(
      http.put("/api/llm_config", async ({ request }) => {
        bodySeen = (await request.json()) as Record<string, unknown>;
        return Response.json({
          provider: String(bodySeen.provider ?? "dashscope"),
          base_url: String(bodySeen.base_url ?? ""),
          api_key_masked: "sk-****test",
          has_api_key: true,
          has_server_default_key: false,
          model: String(bodySeen.model ?? ""),
          persona: String(bodySeen.persona ?? "warm_companion"),
          custom_system_prompt: String(bodySeen.custom_system_prompt ?? ""),
          providers: [],
          personas: [],
        });
      }),
    );

    const { result } = renderHook(() => useUpdateLLMConfig("u-42"), {
      wrapper: makeWrapper(),
    });
    result.current.mutate({
      provider: "deepseek",
      base_url: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      persona: "sharp_critic",
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(bodySeen).toMatchObject({
      user_id: "u-42",
      provider: "deepseek",
      model: "deepseek-chat",
      persona: "sharp_critic",
    });
  });
});

describe("useTestLLMConfig", () => {
  it("posts to /api/llm_config/test and returns latency", async () => {
    const { result } = renderHook(() => useTestLLMConfig(), {
      wrapper: makeWrapper(),
    });
    result.current.mutate({
      user_id: "u-42",
      provider: "dashscope",
      model: "qwen-flash-character",
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.ok).toBe(true);
    expect(result.current.data?.latency_ms).toBe(120);
  });
});
