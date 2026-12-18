"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  GitBranch,
  KeyRound,
  Rocket,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  createGithubManifest,
  deployRepoBots,
  fetchRepos,
  fetchSetupStatus,
  fetchWorkspaceSettings,
  notifySetupUpdated,
  testLlmSettings,
  updateGithubSettings,
  updateLlmSettings,
  type DeployBotsResponse,
  type LlmTestResponse,
  type SetupStatusDTO,
  type WorkspaceSettingsDTO,
} from "@/lib/api";
import type { Repository } from "@/lib/demo-data";

type AgentId = "triage" | "fix" | "review" | "rebase" | "bump_deps" | "plan" | "build";
type StackPreset = "python-uv" | "node-pnpm" | "go" | "rust" | "custom";

const ALL_AGENTS: Array<{ id: AgentId; label: string; desc: string }> = [
  { id: "triage", label: "Triage", desc: "Classify new issues and suggest labels" },
  { id: "fix", label: "Fix", desc: "Reproduce bugs, patch code, verify tests" },
  { id: "review", label: "Review", desc: "Audit PR diffs and enforce policy" },
  { id: "rebase", label: "Rebase", desc: "Keep stale branches up to date" },
  { id: "bump_deps", label: "Bump Deps", desc: "Isolated dependency update PRs" },
  { id: "plan", label: "Plan", desc: "Break features into file-scoped tasks" },
  { id: "build", label: "Build", desc: "Implement approved plan tasks" },
];

const PRESETS: Array<{ id: StackPreset; label: string; cmds: string }> = [
  { id: "python-uv", label: "Python / uv", cmds: "uv run ruff check ., uv run pytest -q" },
  { id: "node-pnpm", label: "Node / pnpm", cmds: "pnpm lint, pnpm test" },
  { id: "go", label: "Go", cmds: "go vet ./..., go test ./..." },
  { id: "rust", label: "Rust", cmds: "cargo clippy --all-targets, cargo test" },
  { id: "custom", label: "Custom", cmds: "make test" },
];

export default function GuidedSetupPage() {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [status, setStatus] = useState<SetupStatusDTO | null>(null);
  const [settings, setSettings] = useState<WorkspaceSettingsDTO | null>(null);
  const [repos, setRepos] = useState<Repository[]>([]);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Step 1: GitHub App Manifest + Manual
  const [appName, setAppName] = useState("RepoHive Bot");
  const [publicUrl, setPublicUrl] = useState("http://localhost:8000");
  const [manualAppId, setManualAppId] = useState("");
  const [manualSlug, setManualSlug] = useState("");
  const [manualPem, setManualPem] = useState("");
  const [manualWebhookSecret, setManualWebhookSecret] = useState("");
  const [manifestPayload, setManifestPayload] = useState<{ action_url: string; manifest_json: string } | null>(null);
  const manifestFormRef = useRef<HTMLFormElement | null>(null);

  // Step 2: LLM / BYOK
  const [llmMode, setLlmMode] = useState<"managed" | "byok">("byok");
  const [defaultModel, setDefaultModel] = useState("openai/gpt-4o-mini");
  const [openaiKey, setOpenaiKey] = useState("");
  const [anthropicKey, setAnthropicKey] = useState("");
  const [openrouterKey, setOpenrouterKey] = useState("");
  const [testProvider, setTestProvider] = useState<"openai" | "anthropic" | "openrouter" | "managed">("openai");
  const [testResult, setTestResult] = useState<LlmTestResponse | null>(null);

  // Step 3: Repos & Guardrails
  const [selectedRepoId, setSelectedRepoId] = useState<string>("");
  const [enabledAgents, setEnabledAgents] = useState<AgentId[]>(["triage", "fix", "review", "rebase", "bump_deps"]);
  const [stackPreset, setStackPreset] = useState<StackPreset>("python-uv");
  const [verifyCommands, setVerifyCommands] = useState("uv run ruff check .\nuv run pytest -q");
  const [allowPaths, setAllowPaths] = useState("**");
  const [denyPaths, setDenyPaths] = useState(".github/workflows/**, .agents/**");
  const [autoMerge, setAutoMerge] = useState(false);
  const [autoMergePaths, setAutoMergePaths] = useState("docs/**, tests/**");
  const [selfDogfood, setSelfDogfood] = useState(true);

  // Step 4: Preview & Deploy
  const [preview, setPreview] = useState<DeployBotsResponse | null>(null);
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [deploying, setDeploying] = useState(false);
  const [deployed, setDeployed] = useState<DeployBotsResponse | null>(null);

  async function refreshAll() {
    const [st, ws, rp] = await Promise.all([
      fetchSetupStatus().catch(() => null),
      fetchWorkspaceSettings().catch(() => null),
      fetchRepos(),
    ]);
    if (st) {
      setStatus(st);
      notifySetupUpdated();
    }
    if (ws) {
      setSettings(ws);
      setManualAppId(ws.github_app_id ?? "");
      setManualSlug(ws.github_app_slug ?? "");
      setLlmMode(ws.llm_mode);
      setDefaultModel(ws.default_model);
    }
    setRepos(rp.data);
    if (rp.data.length > 0 && !selectedRepoId) {
      setSelectedRepoId(rp.data[0].id);
    }
  }

  useEffect(() => {
    void refreshAll();
  }, []);

  async function handleManifestRegister() {
    setError(null);
    setBanner(null);
    try {
      const res = await createGithubManifest({
        app_name: appName.trim() || "RepoHive Bot",
        public_url: publicUrl.trim() || undefined,
      });
      setManifestPayload({ action_url: res.action_url, manifest_json: res.manifest_json });
      setBanner("GitHub App Manifest generated! Submitting to GitHub...");
      setTimeout(() => {
        manifestFormRef.current?.submit();
      }, 150);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate GitHub App Manifest");
    }
  }

  async function handleSaveManualGithub(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBanner(null);
    try {
      const updated = await updateGithubSettings({
        github_app_id: manualAppId || undefined,
        github_app_slug: manualSlug || undefined,
        github_private_key_pem: manualPem || undefined,
        github_webhook_secret: manualWebhookSecret || undefined,
      });
      setSettings(updated);
      setManualPem("");
      setManualWebhookSecret("");
      setBanner("GitHub App credentials encrypted and saved.");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save GitHub settings");
    }
  }

  async function handleSaveLlm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBanner(null);
    try {
      const updated = await updateLlmSettings({
        llm_mode: llmMode,
        default_model: defaultModel,
        fallback_models: [],
        openai_api_key: openaiKey || undefined,
        anthropic_api_key: anthropicKey || undefined,
        openrouter_api_key: openrouterKey || undefined,
      });
      setSettings(updated);
      setOpenaiKey("");
      setAnthropicKey("");
      setOpenrouterKey("");
      setBanner("LLM routing and encrypted keys saved.");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save LLM settings");
    }
  }

  async function handleTestLlm() {
    setError(null);
    setTestResult(null);
    try {
      const res = await testLlmSettings({
        provider: llmMode === "managed" ? "managed" : testProvider,
        model: defaultModel,
      });
      setTestResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "LLM verification failed");
    }
  }

  function toggleAgent(id: AgentId) {
    setEnabledAgents((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  }

  function selectPreset(preset: StackPreset) {
    setStackPreset(preset);
    const match = PRESETS.find((p) => p.id === preset);
    if (match) {
      setVerifyCommands(match.cmds.split(",").map((s) => s.trim()).join("\n"));
    }
  }

  function buildDeployPayload(dryRun: boolean) {
    return {
      agents: enabledAgents,
      stack_preset: stackPreset,
      verify_commands: verifyCommands
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      allow_paths: allowPaths
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      deny_paths: denyPaths
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      auto_merge_enabled: autoMerge,
      auto_merge_paths: autoMergePaths
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      self_dogfood: selfDogfood,
      dry_run: dryRun,
    };
  }

  async function generatePreviewAndAdvance() {
    setError(null);
    setStep(4);
    setActiveFileIdx(0);
    if (!selectedRepoId) return;
    try {
      const res = await deployRepoBots(selectedRepoId, buildDeployPayload(true));
      setPreview(res);
    } catch {
      // Fallback local client-side preview if using sample repo without DB row
      const cmds = verifyCommands.split("\n").map((s) => s.trim()).filter(Boolean);
      const policyObj = {
        version: 1,
        verify: { commands: cmds, timeoutSec: 900 },
        agents: Object.fromEntries(
          enabledAgents.map((a) => [
            a,
            {
              enabled: true,
              allow: allowPaths.split(",").map((s) => s.trim()).filter(Boolean),
              deny: denyPaths.split(",").map((s) => s.trim()).filter(Boolean),
              autoMerge:
                autoMerge && (a === "review" || a === "rebase")
                  ? { authors: "maintainers", paths: autoMergePaths.split(",").map((s) => s.trim()).filter(Boolean) }
                  : false,
            },
          ])
        ),
      };
      const envObj = { baseImage: "python:3.12-slim", timeoutSeconds: 900 };
      setPreview({
        repo_id: selectedRepoId,
        full_name: repos.find((r) => r.id === selectedRepoId)?.full_name ?? "imTusharsingh/repohive",
        dry_run: true,
        status: "preview",
        branch: "repohive/setup-agents",
        self_dogfood: selfDogfood,
        policy: policyObj,
        environment: envObj,
        files: [
          { path: ".agents/policy.json", content: JSON.stringify(policyObj, null, 2) + "\n" },
          { path: ".agents/environment.json", content: JSON.stringify(envObj, null, 2) + "\n" },
          ...enabledAgents.map((a) => ({
            path: `.agents/skills/${a}.md`,
            content: `# ${a} Agent\n\nConfigured via RepoHive Guided Setup Wizard.\n`,
          })),
        ],
        message: "Preview generated.",
      });
    }
  }

  async function handleDeployBots() {
    if (!selectedRepoId) return;
    setDeploying(true);
    setError(null);
    try {
      const res = await deployRepoBots(selectedRepoId, buildDeployPayload(false));
      setDeployed(res);
      setBanner(res.message);
      await refreshAll();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Install the GitHub App on a repository first, then click Deploy & Activate Bots."
      );
    } finally {
      setDeploying(false);
    }
  }

  const STEP_TABS: Array<{ id: 1 | 2 | 3 | 4; label: string; icon: React.ComponentType<{ className?: string }>; done?: boolean }> = [
    { id: 1, label: "1. Connect GitHub", icon: GitBranch, done: status?.github_connected },
    { id: 2, label: "2. LLM / BYOK", icon: KeyRound, done: status?.llm_configured },
    { id: 3, label: "3. Repos & Bots", icon: ShieldCheck, done: (status?.repos_activated ?? 0) > 0 },
    { id: 4, label: "4. Preview & Deploy", icon: Rocket, done: Boolean(deployed) },
  ];

  return (
    <div className="space-y-8">
      <header className="space-y-2 border-b border-[#ddd8cc] pb-6">
        <p className="font-mono text-xs text-[#52514c]">Guided Setup Wizard</p>
        <h1 className="font-display text-4xl text-[#141413]">
          Activate RepoHive bots without touching .env
        </h1>
        <p className="text-sm text-[#52514c] max-w-2xl">
          Connect GitHub, encrypt your LLM keys, pick your repositories (including 1-click
          self-dogfooding), and open a validated <code className="font-mono text-xs">.agents/</code> setup PR.
        </p>
      </header>

      {/* Stepper */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" role="tablist" aria-label="Setup steps">
        {STEP_TABS.map((t) => {
          const Icon = t.icon;
          const active = step === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => (t.id === 4 ? void generatePreviewAndAdvance() : setStep(t.id))}
              className={`text-left px-4 py-3 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                active
                  ? "bg-[#181816] text-[#f7f5f0] border-[#181816]"
                  : "bg-white text-[#141413] border-[#ddd8cc] hover:border-[#141413]"
              }`}
            >
              <span className="flex items-center gap-2 text-xs sm:text-sm font-medium">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t.label}</span>
              </span>
              {t.done && <CheckCircle2 className="h-4 w-4 text-[#0f766e] shrink-0" />}
            </button>
          );
        })}
      </div>

      {banner && (
        <div role="status" className="rounded-lg border border-[#0f766e]/30 bg-[#0f766e]/10 px-4 py-3 text-sm text-[#0f766e]">
          {banner}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-[#c23e1b]/40 bg-[#c23e1b]/10 px-4 py-3 text-sm text-[#8a260c]">
          {error}
        </div>
      )}

      {/* STEP 1: Connect GitHub */}
      {step === 1 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#ddd8cc] bg-white p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="font-semibold text-base text-[#141413]">
                Option A · Managed SaaS Install
              </h2>
              <p className="text-sm text-[#52514c]">
                Install the hosted RepoHive GitHub App directly on your GitHub organization or
                personal repositories.
              </p>
            </div>
            <a
              href={`https://github.com/apps/${status?.github_app_slug || "repohive"}/installations/new`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#181816] text-[#f7f5f0] text-sm font-medium hover:bg-[#2c2c28]"
            >
              Install GitHub App
              <ExternalLink className="h-4 w-4" />
            </a>

            <div className="border-t border-[#efece4] pt-5 space-y-4">
              <div className="space-y-1">
                <h2 className="font-semibold text-base text-[#141413]">
                  Option B · Self-Hosted 1-Click GitHub App Manifest
                </h2>
                <p className="text-sm text-[#52514c]">
                  Automatically registers a private GitHub App with the exact webhook URL and
                  permissions, then encrypts and saves its PEM key &amp; webhook secret in Postgres.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="manifest-app-name" className="block text-xs font-medium text-[#141413]">
                    App name
                  </label>
                  <input
                    id="manifest-app-name"
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="manifest-public-url" className="block text-xs font-medium text-[#141413]">
                    Public API URL
                  </label>
                  <input
                    id="manifest-public-url"
                    value={publicUrl}
                    onChange={(e) => setPublicUrl(e.target.value)}
                    className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={handleManifestRegister}
                className="px-4 py-2.5 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315]"
              >
                Register GitHub App via Manifest
              </button>

              {manifestPayload && (
                <form
                  ref={manifestFormRef}
                  action={manifestPayload.action_url}
                  method="post"
                  className="hidden"
                >
                  <input type="hidden" name="manifest" value={manifestPayload.manifest_json} />
                </form>
              )}
            </div>
          </div>

          <form
            onSubmit={handleSaveManualGithub}
            className="rounded-xl border border-[#ddd8cc] bg-white p-6 space-y-4"
          >
            <div className="space-y-1">
              <h2 className="font-semibold text-base text-[#141413]">
                Option C · Manual GitHub App Credentials
              </h2>
              <p className="text-sm text-[#52514c]">
                Already created a GitHub App? Paste its credentials here—stored encrypted via AES-GCM.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gh-app-id" className="block text-xs font-medium">App ID</label>
                <input
                  id="gh-app-id"
                  value={manualAppId}
                  onChange={(e) => setManualAppId(e.target.value)}
                  placeholder="123456"
                  className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="gh-app-slug" className="block text-xs font-medium">App Slug</label>
                <input
                  id="gh-app-slug"
                  value={manualSlug}
                  onChange={(e) => setManualSlug(e.target.value)}
                  placeholder="repohive-bot"
                  className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="gh-wh-secret" className="block text-xs font-medium">
                Webhook Secret{" "}
                {settings?.github_webhook_secret_configured && (
                  <span className="font-mono text-[#0f766e]">({settings.github_webhook_secret_hint})</span>
                )}
              </label>
              <input
                id="gh-wh-secret"
                type="password"
                value={manualWebhookSecret}
                onChange={(e) => setManualWebhookSecret(e.target.value)}
                placeholder="whsec_..."
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="gh-pem" className="block text-xs font-medium">
                Private Key PEM{" "}
                {settings?.github_private_key_configured && (
                  <span className="font-mono text-[#0f766e]">(configured)</span>
                )}
              </label>
              <textarea
                id="gh-pem"
                rows={4}
                value={manualPem}
                onChange={(e) => setManualPem(e.target.value)}
                placeholder="-----BEGIN RSA PRIVATE KEY-----"
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="flex items-center justify-between pt-2">
              <button
                type="submit"
                className="px-4 py-2 rounded-md border border-[#141413] text-sm font-medium hover:bg-[#141413] hover:text-[#f7f5f0]"
              >
                Save GitHub credentials
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-2 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315]"
              >
                Next: LLM Keys →
              </button>
            </div>
          </form>
        </div>
      )}

      {/* STEP 2: LLM / BYOK */}
      {step === 2 && (
        <form
          onSubmit={handleSaveLlm}
          className="rounded-xl border border-[#ddd8cc] bg-white p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#efece4] pb-4">
            <div>
              <h2 className="font-semibold text-base text-[#141413]">LLM Routing &amp; BYOK Keys</h2>
              <p className="text-sm text-[#52514c]">
                Choose managed cloud routing or supply your own encrypted provider API keys.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-[#ddd8cc] bg-[#f7f5f0] p-1">
              {(["byok", "managed"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setLlmMode(m)}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-medium uppercase ${
                    llmMode === m ? "bg-[#181816] text-[#f7f5f0]" : "text-[#52514c]"
                  }`}
                >
                  {m === "byok" ? "Bring Your Own Key" : "Managed Cloud"}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="llm-model" className="block text-sm font-medium">Default model</label>
              <select
                id="llm-model"
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2.5 text-sm font-mono"
              >
                <option value="openai/gpt-4o-mini">openai/gpt-4o-mini</option>
                <option value="openai/gpt-4o">openai/gpt-4o</option>
                <option value="anthropic/claude-3-5-sonnet">anthropic/claude-3-5-sonnet</option>
                <option value="openrouter/anthropic/claude-3.5-sonnet">openrouter/anthropic/claude-3.5-sonnet</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="test-provider" className="block text-sm font-medium">Verify provider</label>
              <div className="flex gap-2">
                <select
                  id="test-provider"
                  value={testProvider}
                  onChange={(e) => setTestProvider(e.target.value as typeof testProvider)}
                  className="flex-1 rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2.5 text-sm"
                >
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="openrouter">OpenRouter</option>
                  <option value="managed">Managed Cloud</option>
                </select>
                <button
                  type="button"
                  onClick={handleTestLlm}
                  className="px-4 py-2.5 rounded-md border border-[#141413] text-sm font-medium hover:bg-[#141413] hover:text-[#f7f5f0]"
                >
                  Test Connection
                </button>
              </div>
            </div>
          </div>

          {llmMode === "byok" && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="key-openai" className="block text-xs font-medium">
                  OpenAI API Key{" "}
                  {settings?.openai_configured && (
                    <span className="font-mono text-[#0f766e]">({settings.openai_key_hint})</span>
                  )}
                </label>
                <input
                  id="key-openai"
                  type="password"
                  value={openaiKey}
                  onChange={(e) => setOpenaiKey(e.target.value)}
                  placeholder="sk-proj-..."
                  className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="key-anthropic" className="block text-xs font-medium">
                  Anthropic API Key{" "}
                  {settings?.anthropic_configured && (
                    <span className="font-mono text-[#0f766e]">({settings.anthropic_key_hint})</span>
                  )}
                </label>
                <input
                  id="key-anthropic"
                  type="password"
                  value={anthropicKey}
                  onChange={(e) => setAnthropicKey(e.target.value)}
                  placeholder="sk-ant-..."
                  className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="key-openrouter" className="block text-xs font-medium">
                  OpenRouter API Key{" "}
                  {settings?.openrouter_configured && (
                    <span className="font-mono text-[#0f766e]">({settings.openrouter_key_hint})</span>
                  )}
                </label>
                <input
                  id="key-openrouter"
                  type="password"
                  value={openrouterKey}
                  onChange={(e) => setOpenrouterKey(e.target.value)}
                  placeholder="sk-or-..."
                  className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
          )}

          {testResult && (
            <div
              role="status"
              className={`rounded-lg border px-4 py-3 text-sm ${
                testResult.ok
                  ? "border-[#0f766e]/30 bg-[#0f766e]/10 text-[#0f766e]"
                  : "border-[#c23e1b]/40 bg-[#c23e1b]/10 text-[#8a260c]"
              }`}
            >
              <span className="font-mono text-xs mr-2">[{testResult.latency_ms}ms]</span>
              {testResult.message}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-4 py-2 rounded-md border border-[#c6bfb0] text-sm font-medium text-[#52514c] hover:text-[#141413]"
            >
              ← Back
            </button>
            <div className="flex gap-3">
              <button
                type="submit"
                className="px-4 py-2 rounded-md border border-[#141413] text-sm font-medium hover:bg-[#141413] hover:text-[#f7f5f0]"
              >
                Save LLM settings
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-4 py-2 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315]"
              >
                Next: Repos &amp; Bots →
              </button>
            </div>
          </div>
        </form>
      )}

      {/* STEP 3: Repos, Bots & Guardrails */}
      {step === 3 && (
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-1.5">
              <label htmlFor="select-repo" className="block text-sm font-medium">
                Target repository
              </label>
              <select
                id="select-repo"
                value={selectedRepoId}
                onChange={(e) => setSelectedRepoId(e.target.value)}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2.5 text-sm font-mono"
              >
                {repos.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.full_name} ({r.default_branch})
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-lg border border-[#181816] bg-[#181816] text-[#f7f5f0] p-4 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-sm font-medium">
                  <Sparkles className="h-4 w-4 text-[#e05a33]" />
                  Self-Dogfood Mode
                </div>
                <p className="text-xs text-[#b8b3a6]">
                  Let RepoHive maintain this repository automatically with its own agents.
                </p>
              </div>
              <input
                type="checkbox"
                aria-label="Enable Self-Dogfood Mode"
                checked={selfDogfood}
                onChange={(e) => setSelfDogfood(e.target.checked)}
                className="h-5 w-5 accent-[#c23e1b] cursor-pointer"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-sm font-medium">Enable agents ({enabledAgents.length} selected)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {ALL_AGENTS.map((a) => {
                const checked = enabledAgents.includes(a.id);
                return (
                  <label
                    key={a.id}
                    className={`cursor-pointer rounded-lg border p-3 flex items-start gap-2.5 transition-colors ${
                      checked
                        ? "border-[#141413] bg-[#f7f5f0]"
                        : "border-[#ddd8cc] bg-white opacity-75"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAgent(a.id)}
                      className="mt-0.5 accent-[#c23e1b]"
                    />
                    <div>
                      <div className="text-xs font-semibold text-[#141413]">{a.label}</div>
                      <div className="text-[11px] text-[#52514c] leading-snug">{a.desc}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-sm font-medium">Stack preset</div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectPreset(p.id)}
                  className={`px-3.5 py-2 rounded-md border text-xs font-medium transition-colors ${
                    stackPreset === p.id
                      ? "bg-[#181816] text-[#f7f5f0] border-[#181816]"
                      : "bg-[#f7f5f0] text-[#141413] border-[#c6bfb0]"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="verify-cmds" className="block text-xs font-medium">
                Verify commands (one per line)
              </label>
              <textarea
                id="verify-cmds"
                rows={3}
                value={verifyCommands}
                onChange={(e) => setVerifyCommands(e.target.value)}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="allow-paths" className="block text-xs font-medium">
                Allowed path globs
              </label>
              <input
                id="allow-paths"
                value={allowPaths}
                onChange={(e) => setAllowPaths(e.target.value)}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-xs font-mono"
              />
              <label htmlFor="deny-paths" className="block text-xs font-medium pt-2">
                Denied path globs
              </label>
              <input
                id="deny-paths"
                value={denyPaths}
                onChange={(e) => setDenyPaths(e.target.value)}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoMerge}
                  onChange={(e) => setAutoMerge(e.target.checked)}
                  className="accent-[#c23e1b]"
                />
                Allow auto-merge for verified safe paths
              </label>
              <input
                aria-label="Auto-merge paths"
                value={autoMergePaths}
                disabled={!autoMerge}
                onChange={(e) => setAutoMergePaths(e.target.value)}
                className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3 py-2 text-xs font-mono disabled:opacity-50"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-4 py-2 rounded-md border border-[#c6bfb0] text-sm font-medium text-[#52514c] hover:text-[#141413]"
            >
              ← Back
            </button>
            <button
              type="button"
              onClick={() => void generatePreviewAndAdvance()}
              className="px-5 py-2.5 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315]"
            >
              Preview .agents/ files →
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Preview & Deploy */}
      {step === 4 && (
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#efece4] pb-4">
            <div>
              <h2 className="font-semibold text-base text-[#141413]">
                Preview generated configuration for {preview?.full_name}
              </h2>
              <p className="text-sm text-[#52514c]">
                Branch <code className="font-mono text-xs">{preview?.branch || "repohive/setup-agents"}</code> ·{" "}
                {preview?.files.length ?? 0} validated files ready
              </p>
            </div>
            <button
              type="button"
              disabled={deploying}
              onClick={handleDeployBots}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315] disabled:opacity-60"
            >
              <Rocket className="h-4 w-4" />
              {deploying ? "Deploying bots..." : "Deploy & Activate Bots"}
            </button>
          </div>

          {deployed && (
            <div className="rounded-lg border border-[#0f766e]/40 bg-[#0f766e]/10 p-4 text-sm text-[#0f766e] space-y-1">
              <div className="font-semibold">Status: {deployed.status}</div>
              <div>{deployed.message}</div>
              {deployed.pr_url && (
                <a
                  href={deployed.pr_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline font-mono text-xs pt-1"
                >
                  {deployed.pr_url}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}

          {preview && preview.files.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {preview.files.map((f, idx) => (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setActiveFileIdx(idx)}
                    className={`px-3 py-1.5 rounded-md font-mono text-xs border ${
                      activeFileIdx === idx
                        ? "bg-[#181816] text-[#f7f5f0] border-[#181816]"
                        : "bg-[#f7f5f0] text-[#52514c] border-[#ddd8cc]"
                    }`}
                  >
                    {f.path}
                  </button>
                ))}
              </div>
              <pre className="rounded-lg bg-[#181816] text-[#e8e4da] p-4 text-xs overflow-x-auto max-h-96 leading-relaxed">
                <code>{preview.files[activeFileIdx]?.content}</code>
              </pre>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="px-4 py-2 rounded-md border border-[#c6bfb0] text-sm font-medium text-[#52514c] hover:text-[#141413]"
            >
              ← Edit guardrails
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
