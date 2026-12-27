import { ApiError } from "@/api/client";
import {
  useLLMConfig,
  useTestLLMConfig,
  useUpdateLLMConfig,
} from "@/api/hooks/useLLMConfig";
import type { PersonaPreset, ProviderPreset } from "@/api/types";
import { useAuth } from "@/app/AuthContext";
import type React from "react";
import { useEffect, useState } from "react";

interface TestResultState {
  ok: boolean;
  message: string;
  model?: string;
  latencyMs?: number;
}

export default function LLMSettingsPanel() {
  const auth = useAuth();
  const userId = auth.status === "authenticated" ? auth.userId : "";

  const configQuery = useLLMConfig(userId);
  const updateMutation = useUpdateLLMConfig(userId);
  const testMutation = useTestLLMConfig();

  const [providers, setProviders] = useState<ProviderPreset[]>([]);
  const [personas, setPersonas] = useState<PersonaPreset[]>([]);
  const [provider, setProvider] = useState("dashscope");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [clearSavedKey, setClearSavedKey] = useState(false);
  const [persona, setPersona] = useState("warm_companion");
  const [customPrompt, setCustomPrompt] = useState("");
  const [hasApiKey, setHasApiKey] = useState(false);
  const [apiKeyMasked, setApiKeyMasked] = useState("");
  const [hasServerDefaultKey, setHasServerDefaultKey] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const [testResult, setTestResult] = useState<TestResultState | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    const cfg = configQuery.data;
    if (!cfg) return;
    if (cfg.providers.length > 0) setProviders(cfg.providers);
    if (cfg.personas.length > 0) setPersonas(cfg.personas);
    setHasApiKey(cfg.has_api_key);
    setApiKeyMasked(cfg.api_key_masked);
    setHasServerDefaultKey(cfg.has_server_default_key);

    if (!hydrated) {
      setProvider(cfg.provider);
      setBaseUrl(cfg.base_url);
      setModel(cfg.model);
      setPersona(cfg.persona);
      setCustomPrompt(cfg.custom_system_prompt);
      setHydrated(true);
    }
  }, [configQuery.data, hydrated]);

  const activeProviderPreset = providers.find((p) => p.id === provider);

  function handleProviderSelect(preset: ProviderPreset) {
    setProvider(preset.id);
    if (preset.id !== "custom") {
      setBaseUrl(preset.base_url);
      setModel(preset.default_model);
    }
    setTestResult(null);
    setSaveMessage(null);
    setSaveError(null);
  }

  async function handleTestConnection() {
    setTestResult(null);
    setSaveMessage(null);
    try {
      const payload = {
        user_id: userId,
        provider,
        base_url: baseUrl.trim(),
        model: model.trim(),
        ...(apiKeyInput.trim().length > 0
          ? { api_key: apiKeyInput.trim() }
          : {}),
      };
      const res = await testMutation.mutateAsync(payload);
      setTestResult({
        ok: res.ok,
        message: res.message,
        model: res.model,
        latencyMs: res.latency_ms,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof ApiError ? err.detail : "连接测试失败，请重试",
      });
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveMessage(null);
    setSaveError(null);
    try {
      const trimmedKey = apiKeyInput.trim();
      const updated = await updateMutation.mutateAsync({
        provider,
        base_url: baseUrl.trim(),
        model: model.trim(),
        persona,
        custom_system_prompt: customPrompt,
        ...(trimmedKey.length > 0
          ? { api_key: trimmedKey }
          : clearSavedKey
            ? { api_key: "" }
            : {}),
      });
      setHasApiKey(updated.has_api_key);
      setApiKeyMasked(updated.api_key_masked);
      setHasServerDefaultKey(updated.has_server_default_key);
      setApiKeyInput("");
      setClearSavedKey(false);
      setSaveMessage("配置已保存");
    } catch (err) {
      setSaveError(
        err instanceof ApiError ? err.detail : "保存配置失败，请重试",
      );
    }
  }

  if (configQuery.isLoading) {
    return (
      <div className="rounded-2xl border border-ink-dark/10 bg-white/80 p-10 text-center text-sm text-ink-dark/50">
        正在加载 AI 模型配置…
      </div>
    );
  }

  if (configQuery.isError) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-warm-red/20 bg-warm-red/5 p-6 text-center"
      >
        <p className="text-sm text-warm-red">加载 AI 模型配置失败，请重试</p>
        <button
          type="button"
          onClick={() => void configQuery.refetch()}
          className="mt-3 rounded-lg bg-warm-red px-4 py-1.5 text-xs text-white"
        >
          重新加载
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Provider Selection */}
      <section className="rounded-2xl border border-ink-dark/10 bg-white/95 p-5 shadow-sm md:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-ink-dark">模型服务商</h2>
            <p className="mt-0.5 text-xs text-ink-dark/55">
              支持阿里云 DashScope、DeepSeek、OpenAI、Moonshot Kimi、本地 Ollama
              及任意 OpenAI 兼容接口
            </p>
          </div>
          {hasServerDefaultKey && (
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
              服务端已配置默认 Key
            </span>
          )}
        </div>

        <fieldset>
          <legend className="sr-only">选择模型服务商</legend>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {providers.map((preset) => {
              const selected = preset.id === provider;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleProviderSelect(preset)}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                    selected
                      ? "border-warm-red bg-warm-red/10 text-warm-red"
                      : "border-ink-dark/15 bg-xuan-paper/40 text-ink-dark/80 hover:border-warm-red/40"
                  }`}
                >
                  <p className="text-sm font-medium">{preset.label}</p>
                  <p className="mt-0.5 truncate text-[11px] opacity-70">
                    {preset.default_model || "自定义模型"}
                  </p>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="llm-base-url"
              className="mb-1 block text-xs font-medium text-ink-dark/70"
            >
              Base URL
            </label>
            <input
              id="llm-base-url"
              type="url"
              placeholder="https://api.openai.com/v1"
              value={baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value);
                setTestResult(null);
              }}
              className="w-full rounded-lg border border-ink-dark/20 bg-xuan-paper px-3 py-2 text-sm text-ink-dark outline-none transition focus:border-warm-red"
            />
          </div>

          <div>
            <label
              htmlFor="llm-model"
              className="mb-1 block text-xs font-medium text-ink-dark/70"
            >
              模型名称
            </label>
            <input
              id="llm-model"
              type="text"
              placeholder="例如 deepseek-chat / qwen-flash-character"
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                setTestResult(null);
              }}
              className="w-full rounded-lg border border-ink-dark/20 bg-xuan-paper px-3 py-2 text-sm text-ink-dark outline-none transition focus:border-warm-red"
            />
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="llm-api-key"
              className="text-xs font-medium text-ink-dark/70"
            >
              API Key
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {hasApiKey && !clearSavedKey && (
                <>
                  <span className="rounded-full bg-ink-dark/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-ink-dark/75">
                    已保存：{apiKeyMasked}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setClearSavedKey(true);
                      setApiKeyInput("");
                      setTestResult(null);
                    }}
                    className="text-[11px] text-warm-red hover:underline"
                  >
                    清除 Key
                  </button>
                </>
              )}
              {clearSavedKey && (
                <span className="text-[11px] text-amber-700">
                  保存后将清除已保存的 Key
                </span>
              )}
            </div>
          </div>

          <div className="relative">
            <input
              id="llm-api-key"
              type={showApiKey ? "text" : "password"}
              autoComplete="off"
              placeholder={
                hasApiKey && !clearSavedKey
                  ? "留空保持已保存的 Key"
                  : activeProviderPreset &&
                      !activeProviderPreset.requires_api_key
                    ? "本地或兼容服务可选填 Key"
                    : "请输入 API Key"
              }
              value={apiKeyInput}
              onChange={(e) => {
                setApiKeyInput(e.target.value);
                if (e.target.value.length > 0) setClearSavedKey(false);
                setTestResult(null);
              }}
              className="w-full rounded-lg border border-ink-dark/20 bg-xuan-paper py-2 pl-3 pr-16 text-sm text-ink-dark outline-none transition focus:border-warm-red"
            />
            <button
              type="button"
              onClick={() => setShowApiKey((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-0.5 text-xs text-ink-dark/55 hover:text-ink-dark"
            >
              {showApiKey ? "隐藏" : "显示"}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-ink-dark/50">
            {hasApiKey && !clearSavedKey
              ? "留空保持已保存的 Key，输入新值将替换。"
              : activeProviderPreset && !activeProviderPreset.requires_api_key
                ? "当前服务商无需强制填写 API Key。"
                : "API Key 仅保存在服务端数据库并脱敏展示。"}
          </p>
        </div>
      </section>

      {/* Persona Selection */}
      <section className="rounded-2xl border border-ink-dark/10 bg-white/95 p-5 shadow-sm md:p-6">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-ink-dark">AI 伴读人设</h2>
          <p className="mt-0.5 text-xs text-ink-dark/55">
            选择「会意」与你讨论书籍时的语气与视角
          </p>
        </div>

        <fieldset>
          <legend className="sr-only">选择 AI 伴读人设</legend>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {personas.map((item) => {
              const selected = item.id === persona;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setPersona(item.id);
                    setSaveMessage(null);
                  }}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    selected
                      ? "border-warm-red bg-warm-red/10 text-warm-red"
                      : "border-ink-dark/15 bg-xuan-paper/40 text-ink-dark/80 hover:border-warm-red/40"
                  }`}
                >
                  <p className="text-sm font-medium">{item.label}</p>
                  <p className="mt-1 text-xs opacity-75">{item.description}</p>
                </button>
              );
            })}
          </div>
        </fieldset>

        {persona === "custom" && (
          <div className="mt-4">
            <label
              htmlFor="llm-custom-prompt"
              className="mb-1 block text-xs font-medium text-ink-dark/70"
            >
              自定义系统提示词
            </label>
            <textarea
              id="llm-custom-prompt"
              rows={4}
              placeholder="例如：你是一位精通中国古典文学与哲学的读书挚友，回答简洁克制、注重文本细读……"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              className="w-full rounded-lg border border-ink-dark/20 bg-xuan-paper px-3 py-2 text-sm text-ink-dark outline-none transition focus:border-warm-red"
            />
          </div>
        )}
      </section>

      {/* Feedback Messages */}
      {testResult && (
        <div
          role={testResult.ok ? "status" : "alert"}
          className={`rounded-xl border px-4 py-3 text-sm ${
            testResult.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-warm-red/25 bg-warm-red/10 text-warm-red"
          }`}
        >
          {testResult.ok ? (
            <span>
              连接成功 · {testResult.latencyMs ?? 0} ms
              {testResult.model ? `（${testResult.model}）` : ""}
            </span>
          ) : (
            <span>{testResult.message}</span>
          )}
        </div>
      )}

      {saveMessage && (
        <output className="block rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {saveMessage}
        </output>
      )}

      {saveError && (
        <p
          role="alert"
          className="rounded-xl border border-warm-red/25 bg-warm-red/10 px-4 py-3 text-sm text-warm-red"
        >
          {saveError}
        </p>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleTestConnection()}
          disabled={testMutation.isPending}
          className="rounded-lg border border-ink-dark/20 bg-white px-4 py-2 text-sm font-medium text-ink-dark transition hover:border-warm-red/40 hover:text-warm-red disabled:opacity-50"
        >
          {testMutation.isPending ? "测试中…" : "测试连接"}
        </button>

        <button
          type="submit"
          disabled={updateMutation.isPending}
          className="rounded-lg bg-warm-red px-5 py-2 text-sm font-medium text-white transition hover:bg-warm-red/90 disabled:opacity-50"
        >
          {updateMutation.isPending ? "保存中…" : "保存配置"}
        </button>
      </div>
    </form>
  );
}
