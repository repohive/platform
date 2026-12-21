"use client";

import { useEffect, useRef, useState } from "react";
import { OptionsSelect } from "@/components/OptionsSelect";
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
  isSelfHostedSetup,
  notifySetupUpdated,
  syncGithubInstallations,
  testLlmSettings,
  updateGithubSettings,
  updateLlmSettings,
  type DeployBotsResponse,
  type LlmTestResponse,
  type SetupStatusDTO,
  type WorkspaceSettingsDTO,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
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

// Wizard buttons: consistent 44px touch targets, single-line labels, never shrink into neighbors.
const BTN_BASE =
  "inline-flex items-center justify-center gap-2 min-h-11 whitespace-nowrap rounded-md px-4 py-2.5 text-sm font-medium transition-colors";
const BTN_BACK = `${BTN_BASE} w-full sm:w-auto border border-line-strong text-muted hover:text-ink`;
const BTN_SECONDARY = `${BTN_BASE} w-full sm:w-auto border border-ink hover:bg-contrast hover:text-contrast-fg`;
const BTN_PRIMARY = `${BTN_BASE} w-full sm:w-auto bg-accent text-white hover:bg-accent-hover disabled:opacity-60`;
// Mobile: stacked, primary CTA on top (DOM order is reversed visually); desktop: Back left, actions right.
const ACTION_BAR = "flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2";
const ACTION_GROUP = "flex flex-col-reverse sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto";

const INSTALL_ERRORS = new Map([
  ["missing_session", "Your install session expired. Sign in and start the GitHub installation again."],
  ["pending_approval", "Your installation request is pending. Ask a GitHub organization owner to approve it."],
  ["installation_in_use", "This GitHub installation is already connected to another RepoHive workspace."],
  ["github_api", "GitHub could not complete the installation. Please try again."],
]);

function repoCountLabel(count: number) {
  return `${count} ${count === 1 ? "repository" : "repositories"}`;
}

export default function GuidedSetupPage() {
  const { session } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [status, setStatus] = useState<SetupStatusDTO | null>(null);
  const [settings, setSettings] = useState<WorkspaceSettingsDTO | null>(null);
  const [repos, setRepos] = useState<Repository[]>([]);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [statusLoadFailed, setStatusLoadFailed] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Step 1: GitHub connection
  const [appName, setAppName] = useState("RepoHive Bot");
  const [publicUrl, setPublicUrl] = useState<string | null>(null);
  const [manualAppId, setManualAppId] = useState("");
  const [manualSlug, setManualSlug] = useState("");
  const [manualPem, setManualPem] = useState("");
  const [manualWebhookSecret, setManualWebhookSecret] = useState("");
  const [manifestPayload, setManifestPayload] = useState<{ action_url: string; manifest_json: string } | null>(null);
  const manifestFormRef = useRef<HTMLFormElement | null>(null);

  // Step 2: LLM / BYOK
  const llmMode = "byok" as const;
  const [defaultModel, setDefaultModel] = useState("openai/gpt-4o-mini");
  const [openaiKey, setOpenaiKey] = useState("");
  const [anthropicKey, setAnthropicKey] = useState("");
  const [openrouterKey, setOpenrouterKey] = useState("");
  const [testProvider, setTestProvider] = useState<"openai" | "anthropic" | "openrouter">("openai");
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

  async function refreshConnection() {
    const [st, rp] = await Promise.all([fetchSetupStatus().catch(() => null), fetchRepos()]);
    setStatus(st);
    setStatusLoadFailed(!st);
    if (st) {
      notifySetupUpdated();
    }
    setRepos(rp.data);
    setSelectedRepoId((current) =>
      rp.data.some((repo) => repo.id === current) ? current : rp.data[0]?.id ?? ""
    );
  }

  async function refreshAll() {
    const [, ws] = await Promise.all([
      refreshConnection(),
      fetchWorkspaceSettings().catch(() => null),
    ]);
    if (ws) {
      setSettings(ws);
      setManualAppId(ws.github_app_id ?? "");
      setManualSlug(ws.github_app_slug ?? "");
      setDefaultModel(ws.default_model);
    }
  }

  useEffect(() => {
    const url = new URL(window.location.href);
    const installError = url.searchParams.get("github_error");
    if (installError !== null || url.searchParams.get("github_installed") === "1") {
      if (installError !== null) {
        setError(INSTALL_ERRORS.get(installError) ?? "Could not connect the GitHub App. Please try again.");
      } else {
        const count = url.searchParams.get("repos");
        const summary = count && /^\d+$/.test(count) ? ` Synced ${repoCountLabel(Number(count))}.` : "";
        setBanner(`GitHub App installed.${summary}`);
      }
      for (const key of ["github_error", "github_installed", "repos"]) url.searchParams.delete(key);
      window.history.replaceState(null, "", url);
    }
    void refreshAll();
  }, []);

  async function handleSync() {
    setSyncing(true);
    setError(null);
    setBanner(null);
    try {
      const result = await syncGithubInstallations();
      await refreshConnection();
      setBanner(`Synced ${repoCountLabel(result.synced_repos)} from GitHub.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sync repositories from GitHub.");
    } finally {
      setSyncing(false);
    }
  }

  const selfHosted = status && isSelfHostedSetup(status, session?.tenant.mode);
  const showInstall = status && (!selfHosted || Boolean(status.github_app_slug));
  const installations = status?.github_installations ?? [];
  const syncedRepos = status?.connected_repo_count ?? status?.repos_total ?? 0;
  const installUrl = selfHosted && status?.github_app_slug
    ? status.github_install_url || `https://github.com/apps/${encodeURIComponent(status.github_app_slug)}/installations/new`
    : status?.cloud_github_app_configured !== false && status?.github_install_url;
  const defaultPublicUrl = status?.api_public_url?.trim() || (typeof window !== "undefined" ? window.location.origin : "");
  const manifestPublicUrl = publicUrl ?? defaultPublicUrl;

  async function handleManifestRegister() {
    setError(null);
    setBanner(null);
    try {
      const res = await createGithubManifest({
        app_name: appName.trim() || "RepoHive Bot",
        public_url: manifestPublicUrl.trim() || defaultPublicUrl,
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
        provider: testProvider,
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
    if (!selectedRepoId) return;
    setStep(4);
    setActiveFileIdx(0);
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
      <header className="space-y-2 border-b border-line pb-6">
        <p className="font-mono text-xs text-muted">Guided Setup Wizard</p>
        <h1 className="font-display text-4xl text-ink">
          Activate RepoHive bots without touching .env
        </h1>
        <p className="text-sm text-muted max-w-2xl">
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
              disabled={t.id === 4 && !selectedRepoId}
              onClick={() => (t.id === 4 ? void generatePreviewAndAdvance() : setStep(t.id))}
              className={`text-left px-4 py-3 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                active
                  ? "bg-contrast text-contrast-fg border-contrast"
                  : "bg-surface text-ink border-line hover:border-ink"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2 text-xs sm:text-sm font-medium">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t.label}</span>
              </span>
              {t.done && <CheckCircle2 className="h-4 w-4 text-ok shrink-0" />}
            </button>
          );
        })}
      </div>

      {banner && (
        <div role="status" className="rounded-lg border border-ok/30 bg-ok/10 px-4 py-3 text-sm text-ok">
          {banner}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-accent-deep">
          {error}
        </div>
      )}

      {/* STEP 1: Connect GitHub */}
      {step === 1 && (
        <div className="space-y-6">
          {!status && (
            <div role="status" className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
              {statusLoadFailed ? (
                <>
                  Could not load GitHub setup.{" "}
                  <button type="button" className="underline" onClick={() => void refreshConnection()}>Try again</button>
                </>
              ) : "Loading GitHub setup…"}
            </div>
          )}
          {(showInstall || installations.length > 0) && (
            <section className="rounded-xl border border-line bg-surface p-4 sm:p-6 space-y-4">
              {showInstall && (
                <>
                  <h2 className="font-semibold text-base text-ink">Install RepoHive GitHub App</h2>
                  <p className="text-sm text-muted">Choose which repositories RepoHive can access on your GitHub account or organization.</p>
                  {installUrl ? (
                    <a href={installUrl} className={BTN_PRIMARY}>Install GitHub App</a>
                  ) : (
                    <div className="space-y-2">
                      <button type="button" disabled className={BTN_PRIMARY}>Install GitHub App</button>
                      <p className="text-sm text-muted">GitHub App installation is unavailable. Contact your RepoHive administrator to configure the Cloud app.</p>
                    </div>
                  )}
                </>
              )}
              {installations.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-medium">Connected GitHub accounts</h3>
                  <ul className="list-disc pl-5 text-sm">
                    {installations.map((installation) => (
                      <li key={installation.id}>@{installation.account_login}{installation.suspended_at && " (suspended)"}</li>
                    ))}
                  </ul>
                  <p className="text-sm text-muted">{repoCountLabel(syncedRepos)} synced</p>
                  <div className="flex flex-wrap items-center gap-4">
                    <button type="button" disabled={syncing} onClick={handleSync} className={BTN_SECONDARY}>
                      {syncing ? "Syncing repositories…" : "Sync repositories"}
                    </button>
                    <a href="https://github.com/settings/installations" className="text-sm underline">Manage access on GitHub</a>
                  </div>
                </div>
              )}
            </section>
          )}

          {selfHosted && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="rounded-xl border border-line bg-surface p-4 sm:p-6 space-y-4">
                <div className="space-y-1">
                  <h2 className="font-semibold text-base text-ink">
                    Option B · Self-Hosted 1-Click GitHub App Manifest
                  </h2>
                  <p className="text-sm text-muted">
                    Automatically registers a private GitHub App with the exact webhook URL and
                    permissions, then encrypts and saves its PEM key &amp; webhook secret in Postgres.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="manifest-app-name" className="block text-xs font-medium text-ink">
                      App name
                    </label>
                    <input
                      id="manifest-app-name"
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                      className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="manifest-public-url" className="block text-xs font-medium text-ink">
                      Public API URL
                    </label>
                    <input
                      id="manifest-public-url"
                      value={manifestPublicUrl}
                      onChange={(e) => setPublicUrl(e.target.value)}
                      className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleManifestRegister}
                  className={BTN_PRIMARY}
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
              </section>

              <form
                onSubmit={handleSaveManualGithub}
                className="rounded-xl border border-line bg-surface p-4 sm:p-6 space-y-4"
              >
                <div className="space-y-1">
                  <h2 className="font-semibold text-base text-ink">
                    Option C · Manual GitHub App Credentials
                  </h2>
                  <p className="text-sm text-muted">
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
                      className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="gh-app-slug" className="block text-xs font-medium">App Slug</label>
                    <input
                      id="gh-app-slug"
                      value={manualSlug}
                      onChange={(e) => setManualSlug(e.target.value)}
                      placeholder="repohive-bot"
                      className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label htmlFor="gh-wh-secret" className="block text-xs font-medium">
                    Webhook Secret{" "}
                    {settings?.github_webhook_secret_configured && (
                      <span className="font-mono text-ok">({settings.github_webhook_secret_hint})</span>
                    )}
                  </label>
                  <input
                    id="gh-wh-secret"
                    type="password"
                    value={manualWebhookSecret}
                    onChange={(e) => setManualWebhookSecret(e.target.value)}
                    placeholder="whsec_..."
                    className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="gh-pem" className="block text-xs font-medium">
                    Private Key PEM{" "}
                    {settings?.github_private_key_configured && (
                      <span className="font-mono text-ok">(configured)</span>
                    )}
                  </label>
                  <textarea
                    id="gh-pem"
                    rows={4}
                    value={manualPem}
                    onChange={(e) => setManualPem(e.target.value)}
                    placeholder="-----BEGIN RSA PRIVATE KEY-----"
                    className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div className={ACTION_BAR}>
                  <button type="submit" className={BTN_SECONDARY}>
                    Save GitHub credentials
                  </button>
                </div>
              </form>
            </div>
          )}
          {status && (
            <div className="flex justify-end">
              <button type="button" onClick={() => setStep(2)} className={BTN_PRIMARY}>Next: LLM Keys →</button>
            </div>
          )}
        </div>
      )}

      {/* STEP 2: LLM / BYOK */}
      {step === 2 && (
        <form
          onSubmit={handleSaveLlm}
          className="rounded-xl border border-line bg-surface p-4 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone pb-4">
            <div>
              <h2 className="font-semibold text-base text-ink">LLM Routing &amp; BYOK Keys</h2>
              <p className="text-sm text-muted">
                Add your own OpenAI, Anthropic, or OpenRouter API key. Keys are encrypted at rest.
              </p>
            </div>
            <span className="font-mono text-[11px] uppercase px-2 py-1 rounded bg-stone text-muted">Bring Your Own Key</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="llm-model" className="block text-sm font-medium">Default model</label>
              <select
                id="llm-model"
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                className="w-full rounded-md border border-line-strong bg-paper px-3.5 py-2.5 text-sm font-mono"
              >
                <option value="openai/gpt-4o-mini">openai/gpt-4o-mini</option>
                <option value="openai/gpt-4o">openai/gpt-4o</option>
                <option value="anthropic/claude-3-5-sonnet">anthropic/claude-3-5-sonnet</option>
                <option value="openrouter/anthropic/claude-3.5-sonnet">openrouter/anthropic/claude-3.5-sonnet</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="test-provider" className="block text-sm font-medium">Verify provider</label>
              <div className="flex flex-col min-[400px]:flex-row gap-2">
                <select
                  id="test-provider"
                  value={testProvider}
                  onChange={(e) => setTestProvider(e.target.value as typeof testProvider)}
                  className="w-full min-w-0 min-[400px]:flex-1 min-h-11 rounded-md border border-line-strong bg-paper px-3 py-2.5 text-sm"
                >
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="openrouter">OpenRouter</option>
                </select>
                <button
                  type="button"
                  onClick={handleTestLlm}
                  className={`${BTN_SECONDARY} shrink-0 min-[400px]:w-auto`}
                >
                  Test Connection
                </button>
              </div>
            </div>
          </div>

          {true && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="key-openai" className="block text-xs font-medium">
                  OpenAI API Key{" "}
                  {settings?.openai_configured && (
                    <span className="font-mono text-ok">({settings.openai_key_hint})</span>
                  )}
                </label>
                <input
                  id="key-openai"
                  type="password"
                  value={openaiKey}
                  onChange={(e) => setOpenaiKey(e.target.value)}
                  placeholder="sk-proj-..."
                  className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="key-anthropic" className="block text-xs font-medium">
                  Anthropic API Key{" "}
                  {settings?.anthropic_configured && (
                    <span className="font-mono text-ok">({settings.anthropic_key_hint})</span>
                  )}
                </label>
                <input
                  id="key-anthropic"
                  type="password"
                  value={anthropicKey}
                  onChange={(e) => setAnthropicKey(e.target.value)}
                  placeholder="sk-ant-..."
                  className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="key-openrouter" className="block text-xs font-medium">
                  OpenRouter API Key{" "}
                  {settings?.openrouter_configured && (
                    <span className="font-mono text-ok">({settings.openrouter_key_hint})</span>
                  )}
                </label>
                <input
                  id="key-openrouter"
                  type="password"
                  value={openrouterKey}
                  onChange={(e) => setOpenrouterKey(e.target.value)}
                  placeholder="sk-or-..."
                  className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
          )}

          {testResult && (
            <div
              role="status"
              className={`rounded-lg border px-4 py-3 text-sm ${
                testResult.ok
                  ? "border-ok/30 bg-ok/10 text-ok"
                  : "border-accent/40 bg-accent/10 text-accent-deep"
              }`}
            >
              <span className="font-mono text-xs mr-2">[{testResult.latency_ms}ms]</span>
              {testResult.message}
            </div>
          )}

          <div className={ACTION_BAR}>
            <button type="button" onClick={() => setStep(1)} className={BTN_BACK}>
              ← Back
            </button>
            <div className={ACTION_GROUP}>
              <button type="submit" className={BTN_SECONDARY}>
                Save LLM settings
              </button>
              <button type="button" onClick={() => setStep(3)} className={BTN_PRIMARY}>
                Next: Repos &amp; Bots →
              </button>
            </div>
          </div>
        </form>
      )}

      {/* STEP 3: Repos, Bots & Guardrails */}
      {step === 3 && (
        <div className="rounded-xl border border-line bg-surface p-4 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-1.5">
              <label htmlFor="select-repo" className="block text-sm font-medium">
                Target repository
              </label>
              <OptionsSelect
                optionCount={repos.length}
                emptyLabel="No repositories connected yet"
                id="select-repo"
                value={selectedRepoId}
                onChange={(e) => setSelectedRepoId(e.target.value)}
                className="w-full rounded-md border border-line-strong bg-paper px-3.5 py-2.5 text-sm font-mono"
              >
                {repos.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.full_name} ({r.default_branch})
                  </option>
                ))}
              </OptionsSelect>
            </div>

            <div className="rounded-lg border border-panel bg-panel text-panel-fg p-4 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-sm font-medium">
                  <Sparkles className="h-4 w-4 text-accent" />
                  Self-Dogfood Mode
                </div>
                <p className="text-xs text-panel-muted">
                  Let RepoHive maintain this repository automatically with its own agents.
                </p>
              </div>
              <input
                type="checkbox"
                aria-label="Enable Self-Dogfood Mode"
                checked={selfDogfood}
                onChange={(e) => setSelfDogfood(e.target.checked)}
                className="h-5 w-5 accent-accent cursor-pointer"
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
                        ? "border-ink bg-paper"
                        : "border-line bg-surface opacity-75"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAgent(a.id)}
                      className="mt-0.5 accent-accent"
                    />
                    <div>
                      <div className="text-xs font-semibold text-ink">{a.label}</div>
                      <div className="text-[11px] text-muted leading-snug">{a.desc}</div>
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
                      ? "bg-contrast text-contrast-fg border-contrast"
                      : "bg-paper text-ink border-line-strong"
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
                className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-xs font-mono"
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
                className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-xs font-mono"
              />
              <label htmlFor="deny-paths" className="block text-xs font-medium pt-2">
                Denied path globs
              </label>
              <input
                id="deny-paths"
                value={denyPaths}
                onChange={(e) => setDenyPaths(e.target.value)}
                className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoMerge}
                  onChange={(e) => setAutoMerge(e.target.checked)}
                  className="accent-accent"
                />
                Allow auto-merge for verified safe paths
              </label>
              <input
                aria-label="Auto-merge paths"
                value={autoMergePaths}
                disabled={!autoMerge}
                onChange={(e) => setAutoMergePaths(e.target.value)}
                className="w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-xs font-mono disabled:opacity-50"
              />
            </div>
          </div>

          <div className={ACTION_BAR}>
            <button type="button" onClick={() => setStep(2)} className={BTN_BACK}>
              ← Back
            </button>
            <button
              type="button"
              disabled={!selectedRepoId}
              onClick={() => void generatePreviewAndAdvance()}
              className={BTN_PRIMARY}
            >
              Preview .agents/ files →
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Preview & Deploy */}
      {step === 4 && (
        <div className="rounded-xl border border-line bg-surface p-4 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone pb-4">
            <div>
              <h2 className="font-semibold text-base text-ink">
                Preview generated configuration for {preview?.full_name}
              </h2>
              <p className="text-sm text-muted">
                Branch <code className="font-mono text-xs">{preview?.branch || "repohive/setup-agents"}</code> ·{" "}
                {preview?.files.length ?? 0} validated files ready
              </p>
            </div>
            <button
              type="button"
              disabled={deploying}
              onClick={handleDeployBots}
              className={`${BTN_PRIMARY} sm:px-5`}
            >
              <Rocket className="h-4 w-4" />
              {deploying ? "Deploying bots..." : "Deploy & Activate Bots"}
            </button>
          </div>

          {deployed && (
            <div className="rounded-lg border border-ok/40 bg-ok/10 p-4 text-sm text-ok space-y-1">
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
                    className={`max-w-full break-all px-3 py-1.5 min-h-9 rounded-md font-mono text-xs border ${
                      activeFileIdx === idx
                        ? "bg-contrast text-contrast-fg border-contrast"
                        : "bg-paper text-muted border-line"
                    }`}
                  >
                    {f.path}
                  </button>
                ))}
              </div>
              <pre className="rounded-lg bg-panel text-panel-fg p-4 text-xs overflow-x-auto max-h-96 leading-relaxed">
                <code>{preview.files[activeFileIdx]?.content}</code>
              </pre>
            </div>
          )}

          <div className={ACTION_BAR}>
            <button type="button" onClick={() => setStep(3)} className={BTN_BACK}>
              ← Edit guardrails
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
