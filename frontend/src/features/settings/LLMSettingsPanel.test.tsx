import { server } from "@/test/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    userId: "u-1",
    username: "知微",
    avatar: "default_avatar_1.svg",
    signature: "",
    isSingleUserMode: false,
    login: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
  }),
}));

import LLMSettingsPanel from "./LLMSettingsPanel";

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LLMSettingsPanel />
    </QueryClientProvider>,
  );
}

const FULL_PROVIDERS = [
  {
    id: "dashscope",
    label: "阿里云 DashScope",
    base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    default_model: "qwen-flash-character",
    requires_api_key: true,
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    base_url: "https://api.deepseek.com/v1",
    default_model: "deepseek-chat",
    requires_api_key: true,
  },
  {
    id: "ollama",
    label: "本地 Ollama",
    base_url: "http://localhost:11434/v1",
    default_model: "qwen2.5:7b",
    requires_api_key: false,
  },
];

const FULL_PERSONAS = [
  {
    id: "warm_companion",
    label: "温柔知己",
    description: "温暖、富有同理心的阅读伴侣",
  },
  {
    id: "sharp_critic",
    label: "犀利书评人",
    description: "视角独到、直击要害",
  },
  {
    id: "custom",
    label: "自定义提示词",
    description: "完全按你的提示词设定角色",
  },
];

describe("LLMSettingsPanel", () => {
  it("loads providers, auto-fills defaults on switch, and shows saved key/server default badges", async () => {
    server.use(
      http.get("/api/llm_config", () =>
        Response.json({
          provider: "dashscope",
          base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
          api_key_masked: "sk-****8899",
          has_api_key: true,
          has_server_default_key: true,
          model: "qwen-flash-character",
          persona: "warm_companion",
          custom_system_prompt: "",
          providers: FULL_PROVIDERS,
          personas: FULL_PERSONAS,
        }),
      ),
    );

    const user = userEvent.setup();
    renderPanel();

    expect(await screen.findByText("已保存：sk-****8899")).toBeInTheDocument();
    expect(screen.getByText("服务端已配置默认 Key")).toBeInTheDocument();
    expect(screen.getByLabelText("API Key")).toHaveAttribute(
      "placeholder",
      "留空保持已保存的 Key",
    );

    await user.click(screen.getByRole("button", { name: /DeepSeek/ }));
    expect(screen.getByLabelText("Base URL")).toHaveValue(
      "https://api.deepseek.com/v1",
    );
    expect(screen.getByLabelText("模型名称")).toHaveValue("deepseek-chat");
  });

  it("shows custom system prompt textarea when persona is custom and saves config", async () => {
    let savedPayload: Record<string, unknown> | null = null;
    server.use(
      http.put("/api/llm_config", async ({ request }) => {
        savedPayload = (await request.json()) as Record<string, unknown>;
        return Response.json({
          provider: String(savedPayload.provider ?? "dashscope"),
          base_url: String(savedPayload.base_url ?? ""),
          api_key_masked: savedPayload.api_key ? "sk-****new" : "",
          has_api_key: Boolean(savedPayload.api_key),
          has_server_default_key: false,
          model: String(savedPayload.model ?? ""),
          persona: String(savedPayload.persona ?? "warm_companion"),
          custom_system_prompt: String(savedPayload.custom_system_prompt ?? ""),
          providers: [],
          personas: [],
        });
      }),
    );

    const user = userEvent.setup();
    renderPanel();

    await screen.findByRole("button", { name: /自定义提示词/ });
    await user.click(screen.getByRole("button", { name: /自定义提示词/ }));

    const promptBox = screen.getByLabelText("自定义系统提示词");
    await user.type(promptBox, "你是宋代文人风格书友");
    await user.type(screen.getByLabelText("API Key"), "sk-secret-new");
    await user.click(screen.getByRole("button", { name: "保存配置" }));

    expect(await screen.findByText("配置已保存")).toBeInTheDocument();
    expect(savedPayload).toMatchObject({
      user_id: "u-1",
      provider: "dashscope",
      persona: "custom",
      custom_system_prompt: "你是宋代文人风格书友",
      api_key: "sk-secret-new",
    });
    // Providers remain visible even when PUT returns []
    expect(
      screen.getByRole("button", { name: /DeepSeek/ }),
    ).toBeInTheDocument();
  });

  it("clears saved key when 清除 Key is clicked and saved", async () => {
    let savedPayload: Record<string, unknown> | null = null;
    server.use(
      http.get("/api/llm_config", () =>
        Response.json({
          provider: "dashscope",
          base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
          api_key_masked: "sk-****1111",
          has_api_key: true,
          has_server_default_key: false,
          model: "qwen-flash-character",
          persona: "warm_companion",
          custom_system_prompt: "",
          providers: FULL_PROVIDERS,
          personas: FULL_PERSONAS,
        }),
      ),
      http.put("/api/llm_config", async ({ request }) => {
        savedPayload = (await request.json()) as Record<string, unknown>;
        return Response.json({
          provider: String(savedPayload.provider ?? "dashscope"),
          base_url: String(savedPayload.base_url ?? ""),
          api_key_masked: "",
          has_api_key: false,
          has_server_default_key: false,
          model: String(savedPayload.model ?? ""),
          persona: String(savedPayload.persona ?? "warm_companion"),
          custom_system_prompt: "",
          providers: FULL_PROVIDERS,
          personas: FULL_PERSONAS,
        });
      }),
    );

    const user = userEvent.setup();
    renderPanel();

    await screen.findByText("已保存：sk-****1111");
    await user.click(screen.getByRole("button", { name: "清除 Key" }));
    expect(screen.getByText("保存后将清除已保存的 Key")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "保存配置" }));
    await waitFor(() => expect(savedPayload?.api_key).toBe(""));
  });

  it("tests connection and displays green latency badge on success and error on failure", async () => {
    const user = userEvent.setup();
    renderPanel();

    await screen.findByRole("button", { name: "测试连接" });
    await user.click(screen.getByRole("button", { name: "测试连接" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "连接成功 · 120 ms",
    );

    server.use(
      http.post("/api/llm_config/test", () =>
        Response.json({
          ok: false,
          message: "API Key 无效",
          model: "qwen-flash-character",
          latency_ms: 85,
        }),
      ),
    );
    await user.click(screen.getByRole("button", { name: "测试连接" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("API Key 无效");
  });
});
