"use client";
import { Select, Button, useToast } from "@repohive/ui-components";
import { useToastState } from "@/components/ToastScope";
import { SandboxRunnerPanel } from "@/components/SandboxRunnerPanel";
import { SsoScimPanel } from "@/components/SsoScimPanel";

import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  fetchEntitlements,
  fetchWorkspaceSettings,
  githubInstallUrl,
  isSelfHostedSetup,
  syncGithubInstallations,
  notifySetupUpdated,
  testLlmSettings,
  updateGithubSettings,
  updateLlmSettings,
  updateRuntimeSettings,
  type EntitlementsResponseDTO,
  type SetupStatusDTO,
  type WorkspaceSettingsDTO,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { repositoryCapacity, repositoryManagementRequired, repositorySelectionGuidance, requireWorkspaceViewer, workspaceViewer, type WorkspaceViewer } from "@/lib/repository-capacity";
import { MobileNotificationsCard } from "@/components/MobileNotificationsCard";
import { triggerHaptic } from "@/lib/mobile-bridge";

type TabId = "account" | "github" | "llm" | "runtime" | "runner" | "sso" | "danger";

function parseTabParam(raw: string | null): TabId | null {
  if (raw === "github" || raw === "llm" || raw === "runtime" || raw === "runner" || raw === "sso" || raw === "account" || raw === "danger") {
    return raw;
  }
  if (raw === "providers") return "llm";
  return null;
}

function WorkspaceSettingsContent({ initialViewer }: { initialViewer: WorkspaceViewer }) {
  const [viewer] = useState(initialViewer);
  const alive = useRef(false);
  const readVersion = useRef(0);
  const syncingRef = useRef(false);
  useLayoutEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const searchParams = useSearchParams();
  const { session, logout } = useAuth();
  const [tab, setTabState] = useState<TabId>(() => parseTabParam(searchParams.get("tab")) ?? "account");
  const setTab = (next: TabId) => {
    setTabState(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url);
    }
  };
  useEffect(() => {
    const fromUrl = parseTabParam(searchParams.get("tab"));
    if (fromUrl && fromUrl !== tab) setTabState(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  const [status, setStatus] = useState<SetupStatusDTO | null>(null);
  const [entitlement, setEntitlement] = useState<EntitlementsResponseDTO | null>(null);
  const [ws, setWs] = useState<WorkspaceSettingsDTO | null>(null);
  const [, setNotice] = useToastState("success");
  const [error, setError] = useToastState("danger");

  // GitHub
  const [syncing, setSyncing] = useState(false);
  const [appId, setAppId] = useState("");
  const [appSlug, setAppSlug] = useState("");
  const [pem, setPem] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");

  // LLM
  const llmMode = "byok" as const;
  const [defaultModel, setDefaultModel] = useState("openai/gpt-4o-mini");
  const [fallbacks, setFallbacks] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [anthropicKey, setAnthropicKey] = useState("");
  const [openrouterKey, setOpenrouterKey] = useState("");
  const toast = useToast();

  // Runtime
  const [driver, setDriver] = useState<"docker" | "ecs" | "e2b" | "local">("docker");
  const [concurrency, setConcurrency] = useState(4);

  useEffect(() => {
    const next = parseTabParam(searchParams.get("tab"));
    if (next) setTab(next);
  }, [searchParams]);

  useEffect(() => {
    async function reload() {
      const generation = ++readVersion.current;
      setStatus(null);
      setWs(null);
      try {
        await requireWorkspaceViewer(viewer);
        if (!alive.current || generation !== readVersion.current) return;
        const data = await fetchWorkspaceSettings();
        if (!alive.current || generation !== readVersion.current) return;
        const auth = await requireWorkspaceViewer(viewer);
        if (!alive.current || generation !== readVersion.current) return;
        if (data.tenant_id !== viewer.tenantId) throw new Error("Workspace settings scope changed.");
        setStatus(auth.onboarding);
        const allowance = await fetchEntitlements().catch(() => null);
        if (!alive.current || generation !== readVersion.current) return;
        setEntitlement(allowance && allowance.tenant_id === viewer.tenantId ? allowance : null);
        setWs(data);
        setAppId(data.github_app_id ?? "");
        setAppSlug(data.github_app_slug ?? "");
        setDefaultModel(data.default_model);
        setFallbacks(data.fallback_models.join(", "));
        setDriver(data.sandbox_driver);
        setConcurrency(data.max_concurrency);
      } catch (err) {
        if (alive.current && generation === readVersion.current) {
          setError(err instanceof Error ? err.message : "Could not load workspace settings.");
        }
      }
    }
    void reload();
    return () => {
      readVersion.current += 1;
    };
  }, [viewer]);

  async function syncRepositories() {
    if (!viewer.canManageRepositories || syncingRef.current || !status) return;
    syncingRef.current = true;
    const generation = readVersion.current;
    const current = () => alive.current && generation === readVersion.current;
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      await requireWorkspaceViewer(viewer);
      if (!current()) return;
      const result = await syncGithubInstallations();
      if (!current()) return;
      const auth = await requireWorkspaceViewer(viewer);
      if (!current()) return;
      notifySetupUpdated();
      setStatus(auth.onboarding);
      setNotice(`Synced ${result.synced_repos} ${result.synced_repos === 1 ? "repository" : "repositories"} from GitHub. Choose new repositories to activate in Guided Setup.`);
    } catch (err) {
      if (current()) setError(repositoryManagementRequired(err) ? "Ask a workspace owner or admin to sync GitHub repositories." : err instanceof Error ? err.message : "Could not sync GitHub repositories.");
    } finally {
      if (alive.current) setSyncing(false);
      syncingRef.current = false;
    }
  }

  async function saveGithub(e: React.FormEvent) {
    e.preventDefault();
    if (!viewer.canManageRepositories) return;
    setNotice(null);
    setError(null);
    try {
      await requireWorkspaceViewer(viewer);
      if (!alive.current) return;
      const updated = await updateGithubSettings({
        github_app_id: appId || null,
        github_app_slug: appSlug || null,
        github_private_key_pem: pem || null,
        github_webhook_secret: webhookSecret || null,
      });
      if (!alive.current || updated.tenant_id !== viewer.tenantId) return;
      setWs(updated);
      setPem("");
      setWebhookSecret("");
      notifySetupUpdated();
      setNotice("GitHub App settings encrypted and saved.");
    } catch (err) {
      setError(repositoryManagementRequired(err) ? "Ask a workspace owner or admin to change GitHub settings." : err instanceof Error ? err.message : "Could not update GitHub settings");
    }
  }

  async function saveLlm(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      await requireWorkspaceViewer(viewer);
      if (!alive.current) return;
      const updated = await updateLlmSettings({
        llm_mode: llmMode,
        default_model: defaultModel,
        fallback_models: fallbacks.split(",").map((s) => s.trim()).filter(Boolean),
        openai_api_key: openaiKey || null,
        anthropic_api_key: anthropicKey || null,
        openrouter_api_key: openrouterKey || null,
      });
      if (!alive.current || updated.tenant_id !== viewer.tenantId) return;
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
      await requireWorkspaceViewer(viewer);
      if (!alive.current) return;
      const updated = await updateRuntimeSettings({
        sandbox_driver: driver,
        max_concurrency: concurrency,
      });
      if (!alive.current || updated.tenant_id !== viewer.tenantId) return;
      setWs(updated);
      setNotice("Sandbox runtime settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update runtime settings");
    }
  }

  async function runLlmTest() {
    try {
      const prefix = defaultModel.split("/")[0];
      await requireWorkspaceViewer(viewer);
      if (!alive.current) return;
      const res = await testLlmSettings({
        provider: prefix === "anthropic" || prefix === "openrouter" ? prefix : "openai",
        model: defaultModel,
      });
      await requireWorkspaceViewer(viewer);
      if (alive.current) {
        const text = "[" + res.latency_ms + "ms] " + res.message;
        if (res.ok) toast.success(text);
        else toast.danger(text);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test failed");
    }
  }

  const selfHosted = Boolean(
    entitlement?.self_hosted ??
      (status ? isSelfHostedSetup(status, session?.tenant.mode) : session?.tenant.mode === "SELF_HOSTED"),
  );
  // Cloud keeps the per-workspace Custom Runner; Self-Hosted folds it into Sandbox & Concurrency.
  const activeTab: TabId = !selfHosted && tab === "runtime" ? "runner" : selfHosted && tab === "runner" ? "runtime" : tab;

  const installations = status?.github_installations ?? [];
  const installUrl = viewer.canManageRepositories && status && githubInstallUrl(status, Boolean(selfHosted));

  const TABS: Array<{ id: TabId; label: string }> = [
    { id: "account", label: "Account & Workspace" },
    { id: "github", label: selfHosted ? "GitHub App & Webhooks" : "GitHub Connection" },
    { id: "llm", label: "LLM & BYOK Keys" },
    selfHosted
      ? { id: "runtime", label: "Sandbox & Concurrency" }
      : { id: "runner", label: "Custom Runner" },
    { id: "sso", label: "SSO & SCIM" },
    { id: "danger", label: "Danger Zone" },
  ];

  return (
    <div className="space-y-8">
      <header className="space-y-2 border-b border-line pb-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-4xl text-ink">Workspace settings</h1>
          <span
            data-testid="settings-mode-badge"
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider ${
              selfHosted ? "bg-ok/10 text-ok border border-ok/30" : "bg-stone text-ink border border-line"
            }`}
          >
            {selfHosted ? "Self-Hosted (MIT)" : "RepoHive Cloud"}
          </span>
        </div>
        <p className="text-sm text-muted">
          Manage your workspace connections, encrypted LLM keys, and sandbox runtime.
        </p>
      </header>

      <div className="rh-display-flex-row rh-flex-wrap rh-gap-8 rh-border-bottom rh-padding-bottom-16" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => {
              triggerHaptic("selection");
              setTab(t.id);
              setNotice(null);
              setError(null);
            }}
            className={`px-3.5 py-2 rounded-md text-sm font-medium transition-colors ${
              activeTab === t.id
                ? "bg-contrast text-contrast-fg"
                : "bg-surface text-muted border border-line hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === "account" && (
        <div className="space-y-6">
        <div className="rounded-xl border border-line bg-surface p-6 space-y-4">
          <h2 className="font-semibold text-base">Account &amp; Tenant Identity</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-lg bg-paper border border-line">
              <dt className="text-xs text-muted">Signed-in user</dt>
              <dd className="font-medium mt-1">{session?.user?.name}</dd>
              <dd className="font-mono text-xs text-muted mt-0.5">{session?.user?.email}</dd>
            </div>
            <div className="p-4 rounded-lg bg-paper border border-line">
              <dt className="text-xs text-muted">Workspace slug &amp; plan</dt>
              <dd className="font-mono text-sm font-medium mt-1">{session?.tenant?.slug}</dd>
              <dd className="font-mono text-xs text-muted mt-0.5">
                {session?.tenant?.mode} · {session?.tenant?.plan} · role: {session?.role}
              </dd>
            </div>
          </dl>
        </div>
        {!selfHosted && (
          <div className="rounded-xl border border-line bg-surface p-6 space-y-4" data-testid="settings-plan-summary">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-base">Plan &amp; usage limits</h2>
              <Link href="/dashboard/billing" className="text-sm underline">Manage billing</Link>
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div className="p-3 rounded-lg bg-paper border border-line">
                <dt className="text-xs text-muted">Current plan</dt>
                <dd className="font-mono text-sm font-medium mt-1">{entitlement?.plan ?? session?.tenant?.plan ?? "—"}</dd>
              </div>
              <div className="p-3 rounded-lg bg-paper border border-line">
                <dt className="text-xs text-muted">Concurrent runs</dt>
                <dd className="font-mono text-sm font-medium mt-1">{entitlement ? entitlement.limits.concurrency : "—"}</dd>
              </div>
              <div className="p-3 rounded-lg bg-paper border border-line">
                <dt className="text-xs text-muted">Sandbox minutes / mo</dt>
                <dd className="font-mono text-sm font-medium mt-1">{entitlement ? entitlement.limits.sandbox_minutes.toLocaleString() : "—"}</dd>
              </div>
              <div className="p-3 rounded-lg bg-paper border border-line">
                <dt className="text-xs text-muted">Repository slots</dt>
                <dd className="font-mono text-sm font-medium mt-1">{entitlement ? entitlement.limits.max_repos.toLocaleString() : "—"}</dd>
              </div>
            </dl>
            <p className="text-xs text-muted">Concurrency and usage limits are set by your Cloud plan.</p>
          </div>
        )}
        <MobileNotificationsCard />
        </div>
      )}

      {activeTab === "github" && (
        <section className="rounded-xl border border-line bg-surface p-6 space-y-4">
          <h2 className="font-semibold">{selfHosted ? "GitHub installations" : "GitHub Connection"}</h2>
          {status ? (
            <>
              {installations.length ? (
                <ul className="divide-y divide-line text-sm">
                  {installations.map((installation) => (
                    <li key={installation.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="font-medium">@{installation.account_login}</span>
                      <span className={installation.suspended_at ? "text-warn-deep" : "text-ok"}>
                        {installation.suspended_at ? "Suspended" : "Connected"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">No GitHub installations connected.</p>}
              <p className="text-sm text-muted">
                {status.repos_total} discovered · {status.repos_activated} activated. Syncing inventories does not activate bots.
              </p>
              {repositoryCapacity(status, entitlement) && (
                <p data-testid="settings-allowance-guidance" className="text-sm text-ink">
                  {repositorySelectionGuidance(repositoryCapacity(status, entitlement)!, installations.filter(row => !row.suspended_at).map(row => row.account_login))}
                </p>
              )}
              {viewer.canManageRepositories
                ? <Link href="/dashboard/setup?step=repos" className="block w-fit text-sm underline">Choose repositories to activate</Link>
                : <p role="status" className="text-sm text-muted">Only a workspace owner or admin can connect or change GitHub access or activate repositories.</p>}
              <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-gap-16 rh-text-sm pt-2">
                {installUrl && <a href={installUrl} className="rh-button rh-button-primary">{selfHosted ? "Install GitHub App" : "Install RepoHive GitHub App"}</a>}
                {viewer.canManageRepositories && installations.length > 0 && (
                  <>
                    <Button variant="secondary" onClick={syncRepositories} disabled={syncing || installations.every((i) => i.suspended_at)} loading={syncing}>
                      {syncing ? "Syncing repositories…" : "Sync repositories"}
                    </Button>
                    <a href="https://github.com/settings/installations" className="underline">Manage access on GitHub</a>
                  </>
                )}
              </div>
              {viewer.canManageRepositories && !installUrl && !selfHosted && <p className="text-sm text-muted">Contact your administrator to configure the Cloud GitHub App.</p>}
            </>
          ) : <p className="text-sm text-muted">{error ? "Installation status unavailable." : "Loading GitHub installations…"}</p>}
        </section>
      )}
      {activeTab === "github" && selfHosted && viewer.canManageRepositories && (
        <form onSubmit={saveGithub} className="rounded-xl border border-line bg-surface p-6 space-y-5">
          <div className="rh-display-flex-row rh-items-center rh-justify-between">
            <h2 className="font-semibold text-base">GitHub App &amp; Webhook Health</h2>
            <span className="font-mono text-xs px-2.5 py-1 rounded bg-stone text-muted">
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
                className="rh-input rh-width-full rh-font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="s-gh-slug" className="block text-sm font-medium">GitHub App Slug</label>
              <input
                id="s-gh-slug"
                value={appSlug}
                onChange={(e) => setAppSlug(e.target.value)}
                className="rh-input rh-width-full rh-font-mono"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="s-gh-wh" className="block text-sm font-medium">
              Rotate Webhook Secret{" "}
              {ws?.github_webhook_secret_hint && (
                <span className="font-mono text-xs text-ok">({ws.github_webhook_secret_hint})</span>
              )}
            </label>
            <input
              id="s-gh-wh"
              type="password"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              placeholder="Leave blank to keep existing"
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="s-gh-pem" className="block text-sm font-medium">
              Replace Private Key PEM{" "}
              {ws?.github_private_key_hint && (
                <span className="font-mono text-xs text-ok">({ws.github_private_key_hint})</span>
              )}
            </label>
            <textarea
              id="s-gh-pem"
              rows={4}
              value={pem}
              onChange={(e) => setPem(e.target.value)}
              placeholder="Leave blank to keep existing"
              className="rh-input rh-width-full rh-font-mono rh-text-xs"
            />
          </div>
          <Button type="submit" variant="primary">
            Save GitHub settings
          </Button>
        </form>
      )}

      {activeTab === "llm" && (
        <form onSubmit={saveLlm} className="rounded-xl border border-line bg-surface p-6 space-y-5">
          <div className="rh-display-flex-row rh-items-center rh-justify-between rh-gap-16">
            <h2 className="font-semibold text-base">LLM Routing &amp; Encrypted BYOK Keys</h2>
            <Button variant="secondary" size="sm" onClick={runLlmTest}>
              Test Connection
            </Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="s-llm-model" className="block text-xs font-medium">Default model</label>
              <input
                id="s-llm-model"
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                className="rh-input rh-width-full rh-font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="s-llm-fallbacks" className="block text-xs font-medium">Fallback models</label>
              <input
                id="s-llm-fallbacks"
                value={fallbacks}
                onChange={(e) => setFallbacks(e.target.value)}
                placeholder="anthropic/claude-3-5-sonnet"
                className="rh-input rh-width-full rh-font-mono"
              />
            </div>
          </div>

          <p className="text-sm text-muted">Enter a replacement key to rotate it. Leave a field blank to keep its saved key.</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="s-openai" className="block text-xs font-medium">
                OpenAI Key {ws?.openai_key_hint && <span className="font-mono text-ok">({ws.openai_key_hint})</span>}
              </label>
              <input
                id="s-openai"
                type="password"
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                placeholder="sk-..."
                className="rh-input rh-width-full rh-font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="s-anthropic" className="block text-xs font-medium">
                Anthropic Key {ws?.anthropic_key_hint && <span className="font-mono text-ok">({ws.anthropic_key_hint})</span>}
              </label>
              <input
                id="s-anthropic"
                type="password"
                value={anthropicKey}
                onChange={(e) => setAnthropicKey(e.target.value)}
                placeholder="sk-ant-..."
                className="rh-input rh-width-full rh-font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="s-openrouter" className="block text-xs font-medium">
                OpenRouter Key {ws?.openrouter_key_hint && <span className="font-mono text-ok">({ws.openrouter_key_hint})</span>}
              </label>
              <input
                id="s-openrouter"
                type="password"
                value={openrouterKey}
                onChange={(e) => setOpenrouterKey(e.target.value)}
                placeholder="sk-or-..."
                className="rh-input rh-width-full rh-font-mono"
              />
            </div>
          </div>

          <Button type="submit" variant="primary">
            Save LLM settings
          </Button>
        </form>
      )}

      {activeTab === "runtime" && selfHosted && (
        <div className="space-y-6">
        <form onSubmit={saveRuntime} className="rounded-xl border border-line bg-surface p-6 space-y-5">
          <h2 className="font-semibold text-base">Server Sandbox Driver &amp; Concurrency</h2>
          <p className="text-sm text-muted">
            Server-wide defaults for this self-hosted deployment. A workspace-level runner below overrides the default driver when enabled.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="s-driver" className="block text-sm font-medium">Sandbox Driver</label>
              <Select
                id="s-driver"
                aria-label="Sandbox Driver"
                emptyMessage="No drivers available"
                fullWidth
                value={driver}
                onValueChange={(v) => { if (v) setDriver(v as typeof driver); }}
                options={[
                  { value: "docker", label: "docker (Local / Self-Hosted)" },
                  { value: "ecs", label: "ecs (AWS ECS Fargate)" },
                  { value: "e2b", label: "e2b (E2B MicroVMs)" },
                  { value: "local", label: "local (Test / Dev only)" },
                ]}
              />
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
                className="rh-input rh-width-full rh-font-mono"
              />
            </div>
          </div>
          <Button type="submit" variant="primary">
            Save runtime settings
          </Button>
        </form>
        <SandboxRunnerPanel />
        </div>
      )}

      {activeTab === "runner" && !selfHosted && <SandboxRunnerPanel />}

      {activeTab === "sso" && <SsoScimPanel />}

      {activeTab === "danger" && (
        <div className="rounded-xl border border-accent/40 bg-surface p-6 space-y-4">
          <h2 className="font-semibold text-base text-accent-deep">Danger Zone</h2>
          <p className="text-sm text-muted">
            Revoke your current browser session immediately or rotate workspace secrets from the
            GitHub &amp; LLM tabs above.
          </p>
          <Button
            type="button"
            onClick={() => void logout()}
>
            Sign out of this session
          </Button>
        </div>
      )}
    </div>
  );
}


export default function WorkspaceSettingsPage() {
  const { session } = useAuth();
  const viewer = workspaceViewer(session);
  if (!viewer) return <p role="status">Waiting for a workspace session…</p>;
  return (
    <Suspense fallback={<div className="text-sm font-mono text-muted">Loading settings...</div>}>
      <WorkspaceSettingsContent key={viewer.key} initialViewer={viewer} />
    </Suspense>
  );
}
