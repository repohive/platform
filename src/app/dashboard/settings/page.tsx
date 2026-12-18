"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  fetchWorkspaceSettings,
  notifySetupUpdated,
  testLlmSettings,
  updateGithubSettings,
  updateLlmSettings,
  updateRuntimeSettings,
  type LlmTestResponse,
  type WorkspaceSettingsDTO,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { MobileNotificationsCard } from "@/components/MobileNotificationsCard";
import { triggerHaptic } from "@/lib/mobile-bridge";

type TabId = "account" | "github" | "llm" | "runtime" | "danger";

function parseTabParam(raw: string | null): TabId | null {
  if (raw === "github" || raw === "llm" || raw === "runtime" || raw === "account" || raw === "danger") {
    return raw;
  }
  if (raw === "providers") return "llm";
  return null;
}

function WorkspaceSettingsContent() {
  const searchParams = useSearchParams();
  const { session, logout } = useAuth();
  const [tab, setTab] = useState<TabId>(() => parseTabParam(searchParams.get("tab")) ?? "account");
  const [ws, setWs] = useState<WorkspaceSettingsDTO | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // GitHub
  const [appId, setAppId] = useState("");
  const [appSlug, setAppSlug] = useState("");
  const [pem, setPem] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");

  // LLM
  const [llmMode, setLlmMode] = useState<"managed" | "byok">("byok");
  const [defaultModel, setDefaultModel] = useState("openai/gpt-4o-mini");
  const [fallbacks, setFallbacks] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [anthropicKey, setAnthropicKey] = useState("");
  const [openrouterKey, setOpenrouterKey] = useState("");
  const [llmTest, setLlmTest] = useState<LlmTestResponse | null>(null);

  // Runtime
  const [driver, setDriver] = useState<"docker" | "ecs" | "e2b" | "local">("docker");
  const [concurrency, setConcurrency] = useState(4);

  useEffect(() => {
    const next = parseTabParam(searchParams.get("tab"));
    if (next) setTab(next);
  }, [searchParams]);

  useEffect(() => {
    void fetchWorkspaceSettings()
      .then((data) => {
        setWs(data);
        setAppId(data.github_app_id ?? "");
        setAppSlug(data.github_app_slug ?? "");
        setLlmMode(data.llm_mode);
        setDefaultModel(data.default_model);
        setFallbacks(data.fallback_models.join(", "));
        setDriver(data.sandbox_driver);
        setConcurrency(data.max_concurrency);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load settings"));
  }, []);

  async function saveGithub(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      const updated = await updateGithubSettings({
        github_app_id: appId || null,
        github_app_slug: appSlug || null,
        github_private_key_pem: pem || null,
        github_webhook_secret: webhookSecret || null,
      });
      setWs(updated);
      setPem("");
      setWebhookSecret("");
      notifySetupUpdated();
      setNotice("GitHub App settings encrypted and saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update GitHub settings");
    }
  }

  async function saveLlm(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      const updated = await updateLlmSettings({
        llm_mode: llmMode,
        default_model: defaultModel,
        fallback_models: fallbacks.split(",").map((s) => s.trim()).filter(Boolean),
        openai_api_key: openaiKey || null,
        anthropic_api_key: anthropicKey || null,
        openrouter_api_key: openrouterKey || null,
      });
      setWs(updated);
      setOpenaiKey("");
      setAnthropicKey("");
      setOpenrouterKey("");
      notifySetupUpdated();
      setNotice("LLM settings and encrypted BYOK keys updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update LLM settings");
    }
  }

  async function saveRuntime(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      const updated = await updateRuntimeSettings({
        sandbox_driver: driver,
        max_concurrency: concurrency,
      });
      setWs(updated);
      setNotice("Sandbox runtime settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update runtime settings");
    }
  }

  async function runLlmTest() {
    setLlmTest(null);
    try {
      const res = await testLlmSettings({
        provider: llmMode === "managed" ? "managed" : "openai",
        model: defaultModel,
      });
      setLlmTest(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test failed");
    }
  }

  const TABS: Array<{ id: TabId; label: string }> = [
    { id: "account", label: "Account & Workspace" },
    { id: "github", label: "GitHub App & Webhooks" },
    { id: "llm", label: "LLM & BYOK Keys" },
    { id: "runtime", label: "Sandbox & Concurrency" },
    { id: "danger", label: "Danger Zone" },
  ];

  return (
    <div className="space-y-8">
      <header className="space-y-2 border-b border-[#ddd8cc] pb-6">
        <p className="font-mono text-xs text-[#52514c]">Workspace Settings</p>
        <h1 className="font-display text-4xl text-[#141413]">Configuration &amp; Secrets</h1>
        <p className="text-sm text-[#52514c]">
          Workspace credentials (GitHub App & LLM API keys) are configured exclusively here in the UI — never via server .env files — and stored with tenant-bound AES-GCM encryption.
        </p>
      </header>

      <div className="flex flex-wrap gap-2 border-b border-[#ddd8cc] pb-4" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              triggerHaptic("selection");
              setTab(t.id);
              setNotice(null);
              setError(null);
            }}
            className={`px-3.5 py-2 rounded-md text-sm font-medium transition-colors ${
              tab === t.id
                ? "bg-[#181816] text-[#f7f5f0]"
                : "bg-white text-[#52514c] border border-[#ddd8cc] hover:text-[#141413]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {notice && (
        <div role="status" className="rounded-lg border border-[#0f766e]/30 bg-[#0f766e]/10 px-4 py-3 text-sm text-[#0f766e]">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-[#c23e1b]/40 bg-[#c23e1b]/10 px-4 py-3 text-sm text-[#8a260c]">
          {error}
        </div>
      )}

      {tab === "account" && (
        <div className="space-y-6">
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-6 space-y-4">
          <h2 className="font-semibold text-base">Account &amp; Tenant Identity</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-lg bg-[#f7f5f0] border border-[#ddd8cc]">
              <dt className="text-xs text-[#52514c]">Signed-in user</dt>
              <dd className="font-medium mt-1">{session?.user?.name}</dd>
              <dd className="font-mono text-xs text-[#52514c] mt-0.5">{session?.user?.email}</dd>
            </div>
            <div className="p-4 rounded-lg bg-[#f7f5f0] border border-[#ddd8cc]">
              <dt className="text-xs text-[#52514c]">Workspace slug &amp; plan</dt>
              <dd className="font-mono text-sm font-medium mt-1">{session?.tenant?.slug}</dd>
              <dd className="font-mono text-xs text-[#52514c] mt-0.5">
                {session?.tenant?.mode} · {session?.tenant?.plan} · role: {session?.role}
              </dd>
            </div>
          </dl>
        </div>
        <MobileNotificationsCard />
        </div>
      )}

      {tab === "github" && (
        <form onSubmit={saveGithub} className="rounded-xl border border-[#ddd8cc] bg-white p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-base">GitHub App &amp; Webhook Health</h2>
            <span className="font-mono text-xs px-2.5 py-1 rounded bg-[#efece4] text-[#52514c]">
              {ws?.github_private_key_configured ? "PEM configured" : "PEM missing"}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="s-gh-id" className="block text-sm font-medium">GitHub App ID</label>
              <input
                id="s-gh-id"
                value={appId}
                onChange={(e) => setAppId(e.target.value)}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2 text-sm font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="s-gh-slug" className="block text-sm font-medium">GitHub App Slug</label>
              <input
                id="s-gh-slug"
                value={appSlug}
                onChange={(e) => setAppSlug(e.target.value)}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2 text-sm font-mono"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="s-gh-wh" className="block text-sm font-medium">
              Rotate Webhook Secret{" "}
              {ws?.github_webhook_secret_hint && (
                <span className="font-mono text-xs text-[#0f766e]">({ws.github_webhook_secret_hint})</span>
              )}
            </label>
            <input
              id="s-gh-wh"
              type="password"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              placeholder="Leave blank to keep existing"
              className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2 text-sm font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="s-gh-pem" className="block text-sm font-medium">
              Replace Private Key PEM{" "}
              {ws?.github_private_key_hint && (
                <span className="font-mono text-xs text-[#0f766e]">({ws.github_private_key_hint})</span>
              )}
            </label>
            <textarea
              id="s-gh-pem"
              rows={4}
              value={pem}
              onChange={(e) => setPem(e.target.value)}
              placeholder="Leave blank to keep existing"
              className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2 text-xs font-mono"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315]"
          >
            Save GitHub settings
          </button>
        </form>
      )}

      {tab === "llm" && (
        <form onSubmit={saveLlm} className="rounded-xl border border-[#ddd8cc] bg-white p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-semibold text-base">LLM Routing &amp; Encrypted BYOK Keys</h2>
            <button
              type="button"
              onClick={runLlmTest}
              className="px-3.5 py-1.5 rounded-md border border-[#141413] text-xs font-medium hover:bg-[#141413] hover:text-[#f7f5f0]"
            >
              Test Connection
            </button>
          </div>
          {llmTest && (
            <div className="rounded-lg border border-[#0f766e]/30 bg-[#0f766e]/10 px-4 py-2.5 text-xs text-[#0f766e]">
              [{llmTest.latency_ms}ms] {llmTest.message}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="s-llm-mode" className="block text-xs font-medium">Mode</label>
              <select
                id="s-llm-mode"
                value={llmMode}
                onChange={(e) => setLlmMode(e.target.value as "managed" | "byok")}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm"
              >
                <option value="byok">BYOK</option>
                <option value="managed">Managed Cloud</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="s-llm-model" className="block text-xs font-medium">Default model</label>
              <input
                id="s-llm-model"
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="s-llm-fallbacks" className="block text-xs font-medium">Fallback models</label>
              <input
                id="s-llm-fallbacks"
                value={fallbacks}
                onChange={(e) => setFallbacks(e.target.value)}
                placeholder="anthropic/claude-3-5-sonnet"
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="s-openai" className="block text-xs font-medium">
                OpenAI Key {ws?.openai_key_hint && <span className="font-mono text-[#0f766e]">({ws.openai_key_hint})</span>}
              </label>
              <input
                id="s-openai"
                type="password"
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                placeholder="sk-..."
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="s-anthropic" className="block text-xs font-medium">
                Anthropic Key {ws?.anthropic_key_hint && <span className="font-mono text-[#0f766e]">({ws.anthropic_key_hint})</span>}
              </label>
              <input
                id="s-anthropic"
                type="password"
                value={anthropicKey}
                onChange={(e) => setAnthropicKey(e.target.value)}
                placeholder="sk-ant-..."
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="s-openrouter" className="block text-xs font-medium">
                OpenRouter Key {ws?.openrouter_key_hint && <span className="font-mono text-[#0f766e]">({ws.openrouter_key_hint})</span>}
              </label>
              <input
                id="s-openrouter"
                type="password"
                value={openrouterKey}
                onChange={(e) => setOpenrouterKey(e.target.value)}
                placeholder="sk-or-..."
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315]"
          >
            Save LLM settings
          </button>
        </form>
      )}

      {tab === "runtime" && (
        <form onSubmit={saveRuntime} className="rounded-xl border border-[#ddd8cc] bg-white p-6 space-y-5">
          <h2 className="font-semibold text-base">Sandbox Driver &amp; Concurrency</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="s-driver" className="block text-sm font-medium">Sandbox Driver</label>
              <select
                id="s-driver"
                value={driver}
                onChange={(e) => setDriver(e.target.value as typeof driver)}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2.5 text-sm font-mono"
              >
                <option value="docker">docker (Local / Self-Hosted)</option>
                <option value="ecs">ecs (AWS ECS Fargate)</option>
                <option value="e2b">e2b (E2B MicroVMs)</option>
                <option value="local">local (Test / Dev only)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="s-conc" className="block text-sm font-medium">Max Concurrent Runs (1–64)</label>
              <input
                id="s-conc"
                type="number"
                min={1}
                max={64}
                value={concurrency}
                onChange={(e) => setConcurrency(Number(e.target.value))}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2.5 text-sm font-mono"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315]"
          >
            Save runtime settings
          </button>
        </form>
      )}

      {tab === "danger" && (
        <div className="rounded-xl border border-[#c23e1b]/40 bg-white p-6 space-y-4">
          <h2 className="font-semibold text-base text-[#8a260c]">Danger Zone</h2>
          <p className="text-sm text-[#52514c]">
            Revoke your current browser session immediately or rotate workspace secrets from the
            GitHub &amp; LLM tabs above.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="px-4 py-2 rounded-md border border-[#c23e1b] text-[#c23e1b] text-sm font-medium hover:bg-[#c23e1b] hover:text-white transition-colors"
          >
            Sign out of this session
          </button>
        </div>
      )}
    </div>
  );
}


export default function WorkspaceSettingsPage() {
  return (
    <Suspense fallback={<div className="text-sm font-mono text-[#52514c]">Loading settings...</div>}>
      <WorkspaceSettingsContent />
    </Suspense>
  );
}
