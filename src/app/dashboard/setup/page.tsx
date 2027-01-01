"use client";
import { useToastState } from "@/components/ToastScope";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, Select, useToast } from "@repohive/ui-components";
import { RepositoryCapacityState } from "@/components/RepositoryCapacityState";
import {
  privateRepositoryPlanRequired, readRepositoryWorkspace, repositoryActivationHold, repositoryFact,
  repositoryHoldLabel, repositoryInstallationUnavailable, repositoryLimitConflict, repositoryManagementRequired,
  repositorySelectionGuidance, requireWorkspaceViewer, workspaceViewer,
  type RepositoryWorkspace, type WorkspaceViewer,
} from "@/lib/repository-capacity";
import {
  CheckCircle2,
  GitBranch,
  KeyRound,
  Rocket,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  createGithubManifest,
  deleteLlmProviderKey,
  detectRepoStack,
  syncGithubInstallations,
  type ProviderStatusDTO,
  type StackDetectionDTO,
  deployRepoBots,
  fetchWorkspaceSettings,
  githubInstallUrl,
  isSelfHostedSetup,
  notifySetupUpdated,
  testLlmSettings,
  updateGithubSettings,
  updateLlmSettings,
  type ExtendedDeployBotsRequest as DeployBotsRequest,
  type DeployBotsResponse,
  type WorkspaceSettingsDTO,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useEntitlements } from "@/components/FeatureGate";
import { subscribeWorkspaceResume } from "@/lib/workspace-resume";
import { notifyExternalFlowComplete, openExternalFlowTab, subscribeExternalFlowComplete } from "@/lib/external-flow";

type SetupStep = "github" | "llm" | "repos";
type AgentId = "triage" | "fix" | "review" | "rebase" | "bump_deps" | "plan" | "build";
type StackPreset = "node-npm" | "node-pnpm" | "node-yarn" | "node-bun" | "python-uv" | "go" | "rust" | "custom";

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
  { id: "node-npm", label: "Node / npm", cmds: "npm test" },
  { id: "node-pnpm", label: "Node / pnpm", cmds: "pnpm lint, pnpm test" },
  { id: "node-yarn", label: "Node / yarn", cmds: "yarn lint, yarn test" },
  { id: "node-bun", label: "Node / bun", cmds: "bun test" },
  { id: "python-uv", label: "Python / uv", cmds: "uv run ruff check ., uv run pytest -q" },
  { id: "go", label: "Go", cmds: "go vet ./..., go test ./..." },
  { id: "rust", label: "Rust", cmds: "cargo clippy --all-targets, cargo test" },
  { id: "custom", label: "Custom", cmds: "make test" },
];

// Wizard buttons: consistent 44px touch targets, single-line labels, never shrink into neighbors.
const BTN_BASE = "rh-button rh-gap-8 min-h-11 whitespace-nowrap w-full sm:w-auto";
const BTN_BACK = `${BTN_BASE} rh-button-ghost`;
const BTN_SECONDARY = `${BTN_BASE} rh-button-secondary`;
const BTN_PRIMARY = `${BTN_BASE} rh-button-primary`;
// Mobile: stacked, primary CTA on top (DOM order is reversed visually); desktop: Back left, actions right.
const ACTION_BAR = "flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2";
const ACTION_GROUP = "flex flex-col-reverse sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto";

const INSTALL_ERRORS = new Map([
  ["missing_session", "Your install session expired. Sign in and start the GitHub installation again."],
  ["repo_manage_required", "Ask a workspace owner or admin to connect or manage the GitHub App."],
  ["pending_approval", "Your installation request is pending. Ask a GitHub organization owner to approve it."],
  ["installation_in_use", "This GitHub installation is already connected to another RepoHive workspace."],
  ["workspace_mismatch", "This installation was started in another workspace. Sign in to that workspace and try again."],
  ["install_oauth_unconfigured", "Contact your RepoHive administrator to configure GitHub App user authorization, then retry the installation."],
  ["install_oauth_failed", "GitHub could not authorize this installation. Restart the installation and approve the authorization request."],
  ["installation_access_denied", "Your GitHub account does not have access to this installation. Use an account with installation access."],
  ["install_oauth_required", "Organization installations require GitHub user authorization. Ask your administrator to enable authorization during installation."],
  ["github_login_required", "Sign in with the GitHub account that owns this personal installation, then try again."],
  ["github_api", "GitHub could not complete the installation. Please try again."],
]);

function repoCountLabel(count: number) {
  return `${count} ${count === 1 ? "repository" : "repositories"}`;
}

function verifiedSetupPr(result: DeployBotsResponse, expectedName: string): string | null {
  if (result.status !== "pr_opened" || typeof result.pr_url !== "string") return null;
  try {
    const url = new URL(result.pr_url);
    const parts = url.pathname.split("/");
    if (url.origin !== "https://github.com" || url.username || url.password || url.search || url.hash
        || parts[0] !== "" || parts.length !== 5 || parts[3] !== "pull" || !/^[1-9][0-9]*$/.test(parts[4])
        || `${parts[1]}/${parts[2]}`.toLowerCase() !== expectedName.toLowerCase()) return null;
    return url.href;
  } catch {
    return null;
  }
}

function GuidedSetup({ viewer }: { viewer: WorkspaceViewer }) {
  const params = useSearchParams();
  const requestedStep = params.get("step");
  const { entitlements } = useEntitlements();
  const requestedRepo = params.get("repo");
  const [snapshot, setSnapshot] = useState<RepositoryWorkspace | null>(null);
  const status = snapshot?.status ?? null;
  const repos = snapshot?.repos ?? [];
  const [settings, setSettings] = useState<WorkspaceSettingsDTO | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [installedRepoCount, setInstalledRepoCount] = useState<number | null | undefined>(undefined);
  const [, setError] = useToastState("danger");

  const [statusLoadFailed, setStatusLoadFailed] = useState(false);
  const [inventoryUnavailable, setInventoryUnavailable] = useState(false);
  const [connectionLoading, setConnectionLoading] = useState(true);
  const alive = useRef(false);
  useLayoutEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const connectionVersion = useRef(0);
  const previewVersion = useRef(0);
  const sending = useRef(false);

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
  const toast = useToast();

  // Step 3: Repos & Guardrails
  const [selectedRepoId, setSelectedRepoId] = useState<string>("");
  const [enabledAgents, setEnabledAgents] = useState<AgentId[]>(["triage", "fix", "review", "rebase", "bump_deps"]);
  const [stackPreset, setStackPreset] = useState<StackPreset>("node-npm");
  const [detectingStack, setDetectingStack] = useState(false);
  const [detectedStack, setDetectedStack] = useState<StackDetectionDTO | null>(null);
  const [editedEnvJson, setEditedEnvJson] = useState<string | null>(null);
  const [envJsonError, setEnvJsonError] = useState<string | null>(null);
  const [llmTestResult, setLlmTestResult] = useState<{ ok: boolean; provider: string; message: string; at: string } | null>(null);
  const [removingProvider, setRemovingProvider] = useState<string | null>(null);
  const [waitingGithubInstall, setWaitingGithubInstall] = useState(false);
  const [canCloseTabBanner, setCanCloseTabBanner] = useState(false);
  const [syncingRepos, setSyncingRepos] = useState(false);
  const [verifyCommands, setVerifyCommands] = useState("uv run ruff check .\nuv run pytest -q");
  const [allowPaths, setAllowPaths] = useState("**");
  const [denyPaths, setDenyPaths] = useState(".github/workflows/**, .agents/**");
  const [autoMerge, setAutoMerge] = useState(false);
  const [autoMergePaths, setAutoMergePaths] = useState("docs/**, tests/**");
  const [selfDogfood, setSelfDogfood] = useState(true);

  // Preview and deploy within the repository step.
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<DeployBotsResponse | null>(null);
  const [previewRequest, setPreviewRequest] = useState<{
    repoId: string; scope: string; generation: number; previewEpoch: number; fact: string; payload: DeployBotsRequest;
  } | null>(null);
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [deploying, setDeploying] = useState(false);
  const [deployed, setDeployed] = useState<{ repoId: string; installationId: string; repoName: string; prUrl: string | null } | null>(null);

  async function refreshConnection(retainOutcome = false) {
    const generation = ++connectionVersion.current;
    clearPreview();
    if (!retainOutcome) setDeployed(null);
    setSnapshot(null);
    setConnectionLoading(true);
    const next = await readRepositoryWorkspace(viewer).catch(() => null);
    if (!alive.current || generation !== connectionVersion.current) return;
    setSnapshot(next);
    if (!next) setDeployed(null);
    setStatusLoadFailed(!next);
    setInventoryUnavailable(!next);
    setSelectedRepoId((current) => {
      if (current && next?.repos.some((repo) => repo.id === current)) return current;
      const requestedRepo = params.get("repo");
      if (requestedRepo && next?.repos.some((repo) => repo.id === requestedRepo)) return requestedRepo;
      const activated = next?.repos.find((repo) => repo.enabled);
      return activated?.id ?? next?.repos[0]?.id ?? "";
    });
    setConnectionLoading(false);
  }

  async function refreshAll(retainOutcome = false) {
    const connection = refreshConnection(retainOutcome);
    const generation = connectionVersion.current;
    const [, ws] = await Promise.all([connection, fetchWorkspaceSettings().catch(() => null)]);
    if (!alive.current || generation !== connectionVersion.current) return;
    if (ws?.tenant_id === viewer.tenantId) {
      setSettings(ws);
      setManualAppId(ws.github_app_id ?? "");
      setManualSlug(ws.github_app_slug ?? "");
      setDefaultModel(ws.default_model);
    } else {
      setSettings(null);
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
        setInstalledRepoCount(count && /^\d+$/.test(count) ? Number(count) : null);
      }
      for (const key of ["github_error", "github_installed", "repos"]) url.searchParams.delete(key);
      window.history.replaceState(null, "", url);
    }
    void refreshAll();
    const recheck = () => { void refreshConnection(); };
    window.addEventListener("focus", recheck);
    window.addEventListener("storage", recheck);
    window.addEventListener("popstate", recheck);
    return () => {
      connectionVersion.current += 1;
      previewVersion.current += 1;
      window.removeEventListener("focus", recheck);
      window.removeEventListener("storage", recheck);
      window.removeEventListener("popstate", recheck);
    };
  }, []);

  const nextIncompleteStep = !status?.github_connected ? "github" : !status.llm_configured ? "llm" : "repos";
  const step = requestedStep === "github" || requestedStep === "llm" || requestedStep === "repos"
    ? requestedStep : nextIncompleteStep;

  function clearPreview() {
    previewVersion.current += 1;
    setPreview(null);
    setPreviewRequest(null);
  }

  function setStep(next: SetupStep) {
    if (sending.current) return;
    clearPreview();
    setDeployed(null);
    const url = new URL(window.location.href);
    url.searchParams.set("step", next);
    window.history.pushState(null, "", url);
  }

  const selfHosted = status && isSelfHostedSetup(status);
  const capacity = snapshot?.capacity ?? null;
  const selectedRepo = repos.find((repo) => repo.id === selectedRepoId);
  const orderedRepos = [...repos].sort((left, right) =>
    Number(right.id === requestedRepo) - Number(left.id === requestedRepo));
  const liveInstallations = new Set(status?.github_installations.filter(row => !row.suspended_at).map(row => row.id));
  const activationHold = snapshot && selectedRepo ? repositoryActivationHold(snapshot, selectedRepo) : null;
  const selectionReady = Boolean(viewer.canManageRepositories && selectedRepo && snapshot && !connectionLoading
    && !inventoryUnavailable && !activationHold);
  const showInstall = viewer.canManageRepositories && status && (!selfHosted || Boolean(status.github_app_slug));
  const installations = status?.github_installations ?? [];
  const connectedAccounts = installations.filter(row => !row.suspended_at).map(row => row.account_login);
  const allowanceGuidance = capacity ? repositorySelectionGuidance(capacity, connectedAccounts) : null;
  const installBanner = installedRepoCount === undefined ? null
    : `GitHub App installed.${installedRepoCount === null ? "" : ` Synced ${repoCountLabel(installedRepoCount)}.`}${allowanceGuidance ? ` ${allowanceGuidance}` : ""} Choose which repositories to activate in Repos & Bots.`;
  const shownBanner = banner ?? installBanner;
  const installUrl = status && githubInstallUrl(status, Boolean(selfHosted));
  const defaultPublicUrl = status?.api_public_url?.trim() || (typeof window !== "undefined" ? window.location.origin : "");
  const manifestPublicUrl = publicUrl ?? defaultPublicUrl;

  async function handleManifestRegister() {
    if (!viewer.canManageRepositories) return;
    setError(null);
    setBanner(null);
    try {
      await requireWorkspaceViewer(viewer);
      if (!alive.current) return;
      const generation = connectionVersion.current;
      const res = await createGithubManifest({
        app_name: appName.trim() || "RepoHive Bot",
        public_url: manifestPublicUrl.trim() || defaultPublicUrl,
      });
      if (!alive.current || generation !== connectionVersion.current) return;
      setManifestPayload({ action_url: res.action_url, manifest_json: res.manifest_json });
      setBanner("GitHub App Manifest generated! Submitting to GitHub...");
      setTimeout(() => {
        if (alive.current && generation === connectionVersion.current) manifestFormRef.current?.submit();
      }, 150);
    } catch (err) {
      setError(repositoryManagementRequired(err) ? "Ask a workspace owner or admin to connect the GitHub App." : err instanceof Error ? err.message : "Could not generate GitHub App Manifest");
    }
  }

  async function handleSaveManualGithub(e: React.FormEvent) {
    e.preventDefault();
    if (!viewer.canManageRepositories) return;
    setError(null);
    setBanner(null);
    try {
      await requireWorkspaceViewer(viewer);
      if (!alive.current) return;
      const updated = await updateGithubSettings({
        github_app_id: manualAppId || undefined,
        github_app_slug: manualSlug || undefined,
        github_private_key_pem: manualPem || undefined,
        github_webhook_secret: manualWebhookSecret || undefined,
      });
      if (!alive.current || updated.tenant_id !== viewer.tenantId) return;
      setSettings(updated);
      setManualPem("");
      setManualWebhookSecret("");
      setBanner("GitHub App credentials encrypted and saved.");
      await refreshAll();
    } catch (err) {
      setError(repositoryManagementRequired(err) ? "Ask a workspace owner or admin to change GitHub settings." : err instanceof Error ? err.message : "Could not save GitHub settings");
    }
  }

  async function handleSaveLlm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBanner(null);
    try {
      await requireWorkspaceViewer(viewer);
      if (!alive.current) return;
      const updated = await updateLlmSettings({
        llm_mode: llmMode,
        default_model: defaultModel,
        fallback_models: settings?.fallback_models ?? [],
        openai_api_key: openaiKey || undefined,
        anthropic_api_key: anthropicKey || undefined,
        openrouter_api_key: openrouterKey || undefined,
      });
      if (!alive.current || updated.tenant_id !== viewer.tenantId) return;
      setSettings(updated);
      setOpenaiKey("");
      setAnthropicKey("");
      setOpenrouterKey("");
      setBanner("LLM routing and encrypted keys saved.");
      if (status?.github_connected && (updated.openai_configured || updated.anthropic_configured || updated.openrouter_configured)) {
        setStep("repos");
      }
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save LLM settings");
    }
  }

  async function handleTestLlm() {
    setError(null);
    try {
      await requireWorkspaceViewer(viewer);
      if (!alive.current) return;
      setLlmTestResult(null);
      const res = await testLlmSettings({
        provider: testProvider,
        model: defaultModel,
      });
      await requireWorkspaceViewer(viewer);
      if (alive.current) {
        const text = "[" + res.latency_ms + "ms] " + res.message;
        if (res.ok) toast.success(text);
        else toast.danger(text);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "LLM verification failed");
    }
  }


  async function runDetectStack(repoId: string, silent = false) {
    if (!repoId) return;
    setDetectingStack(true);
    try {
      const det = await detectRepoStack(repoId);
      setDetectedStack(det);
      setStackPreset(det.stack);
      if (det.verify_commands && det.verify_commands.length > 0) {
        setVerifyCommands(det.verify_commands.join(", "));
      }
      if (!silent) {
        setBanner(`Detected ${det.stack} stack for ${det.full_name}.`);
      }
    } catch {
      if (!silent) {
        setError("Could not auto-detect stack for this repository. Choose a preset manually.");
      }
    } finally {
      setDetectingStack(false);
    }
  }

  useEffect(() => {
    if (step === "repos" && selectedRepoId) {
      setDetectedStack(null);
      setEditedEnvJson(null);
      setEnvJsonError(null);
      void runDetectStack(selectedRepoId, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRepoId, step]);

  function isAgentEntitled(agentId: AgentId): { allowed: boolean; requiredPlan: string } {
    const agentsMap = (entitlements as { agents?: Record<string, { allowed: boolean; required_plan?: string }> } | null)?.agents;
    if (agentsMap && agentsMap[agentId]) {
      return {
        allowed: agentsMap[agentId].allowed,
        requiredPlan: String(agentsMap[agentId].required_plan || "TEAM").toUpperCase(),
      };
    }
    if (agentId === "plan" || agentId === "build") {
      const feat = entitlements?.features?.["plan_and_build"];
      if (feat) {
        return { allowed: feat.allowed, requiredPlan: String(feat.required_plan || "TEAM").toUpperCase() };
      }
    }
    return { allowed: true, requiredPlan: "FREE" };
  }

  function toggleAgent(id: AgentId) {
    if (!isAgentEntitled(id).allowed) return;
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

  function buildDeployPayload(dryRun: boolean): DeployBotsRequest {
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

  async function generatePreview() {
    setError(null);
    if (!selectionReady || !snapshot || !selectedRepo || previewing || sending.current) return;
    const repoId = selectedRepo.id;
    const payload = buildDeployPayload(true);
    const generation = connectionVersion.current;
    const previewEpoch = ++previewVersion.current;
    const current = () => alive.current && generation === connectionVersion.current && previewEpoch === previewVersion.current;
    setPreviewing(true);
    setActiveFileIdx(0);
    try {
      await requireWorkspaceViewer(viewer);
      if (!current()) return;
      const result = await deployRepoBots(repoId, payload);
      if (!current()) return;
      await requireWorkspaceViewer(viewer);
      if (!current()) return;
      if (result.dry_run !== true || result.status !== "preview" || result.repo_id !== repoId
          || result.full_name !== selectedRepo.full_name || !Array.isArray(result.files) || !result.files.length) {
        setError("The preview did not match the selected repository. Generate a new preview.");
        return;
      }
      setPreviewRequest({ repoId, scope: viewer.key, generation, previewEpoch,
        fact: repositoryFact(snapshot, selectedRepo), payload });
      setPreview(result);
    } catch (err) {
      if (current()) {
        setError(err instanceof Error ? err.message : "Could not preview the repository configuration.");
      }
    } finally {
      if (alive.current) setPreviewing(false);
    }
  }

  async function handleDeployBots() {
    const bound = previewRequest;
    if (!bound || bound.scope !== viewer.key || !selectionReady || sending.current
        || preview?.repo_id !== selectedRepoId || bound.repoId !== selectedRepoId) return;
    const current = () => alive.current && bound.generation === connectionVersion.current
      && bound.previewEpoch === previewVersion.current;
    if (!current()) return;
    sending.current = true;
    setDeploying(true);
    setError(null);
    setBanner(null);
    setDeployed(null);
    try {
      const verified = await readRepositoryWorkspace(viewer);
      if (!current()) return;
      const repo = verified.repos.find(item => item.id === bound.repoId);
      if (!repo || repositoryFact(verified, repo) !== bound.fact || repositoryActivationHold(verified, repo)) {
        setError("Repository access or allowance changed. Review the latest status and create a new preview.");
        await refreshConnection();
        return;
      }
      // Send once, using only the chosen ID and the configuration the user previewed.
      // Core independently authenticates and rechecks scope, role and quota under lock.
      const result = await deployRepoBots(bound.repoId, { ...bound.payload, dry_run: false });
      if (!current()) return;
      await requireWorkspaceViewer(viewer);
      if (!current()) return;
      if (result.repo_id !== bound.repoId || result.full_name !== repo.full_name || result.dry_run !== false
          || !["configured_locally", "pr_opened"].includes(result.status)) {
        setError("Could not confirm activation. Check repository status before trying again.");
        await refreshConnection();
        return;
      }
      clearPreview();
      setDeployed({ repoId: repo.id, installationId: repo.installation_id, repoName: repo.full_name, prUrl: verifiedSetupPr(result, repo.full_name) });
      window.history.replaceState(null, "", "/dashboard/setup");
      notifySetupUpdated();
      await refreshAll(true);
    } catch (err) {
      if (!current()) return;
      if (repositoryLimitConflict(err)) {
        setError("The server reports no available slot. Check the refreshed allowance before choosing a repository again.");
      } else if (privateRepositoryPlanRequired(err)) {
        setError("Your Cloud plan does not support private repositories. Choose a public repository or view plans.");
      } else if (repositoryManagementRequired(err)) {
        setError("Ask a workspace owner or admin to manage repositories.");
      } else if (repositoryInstallationUnavailable(err)) {
        setError("The GitHub installation is no longer available. Reconnect it in Settings.");
      } else {
        setError(err instanceof Error
          ? err.message + " Check repository status before trying again."
          : "Could not confirm activation. Check repository status before trying again.");
      }
      await refreshConnection();
    } finally {
      if (alive.current) setDeploying(false);
      sending.current = false;
    }
  }

  const activationStillPresent = deployed && snapshot?.repos.some(repo => repo.id === deployed.repoId
    && repo.installation_id === deployed.installationId && repo.enabled === true);
  const activationOutcome = deployed && (
    <section role="status" className="rounded-md border border-line-strong bg-paper p-3 text-sm text-ink">
      {deployed.prUrl ? <>
        RepoHive recorded activation for {deployed.repoName} and opened a GitHub setup pull request. Review it before merging.{" "}
        <a href={deployed.prUrl} target="_blank" rel="noreferrer" className="underline">View setup pull request</a>
      </> : <>
        RepoHive recorded activation for {deployed.repoName}, but did not confirm a GitHub setup pull request. A setup branch or some files may already exist. Check GitHub before trying again.
      </>}
      {snapshot && !activationStillPresent && <p className="mt-1 text-muted">
        The latest inventory no longer shows this repository activated under the same GitHub installation.
      </p>}
    </section>
  );

  const STEP_TABS: Array<{ id: SetupStep; label: string; icon: React.ComponentType<{ className?: string }>; done?: boolean }> = [
    { id: "github", label: "1. Connect GitHub", icon: GitBranch, done: status?.github_connected },
    { id: "llm", label: "2. LLM / BYOK", icon: KeyRound, done: status?.llm_configured },
    { id: "repos", label: "3. Repos & Bots", icon: ShieldCheck, done: (status?.repos_activated ?? 0) > 0 },
  ];

  if (status?.completed && requestedStep !== "repos") {
    return (
      <section className="max-w-2xl space-y-4 rounded-xl border border-line bg-surface p-6 sm:p-8">
        <CheckCircle2 className="h-7 w-7 text-ok" aria-hidden="true" />
        <h1 className="font-display text-4xl">Workspace connected</h1>
        <p className="text-sm text-muted">GitHub is connected and your LLM key is configured. Activated repositories · {status.repos_activated}</p>
        {shownBanner && <p role="status" className="text-sm text-ok">
          {shownBanner}{" "}
          {installedRepoCount !== undefined && !banner && (
            <Button variant="link" type="button" onClick={() => setStep("repos")}>Choose repositories</Button>
          )}
        </p>}
        {activationOutcome}
        <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-gap-16">
          <Link href="/dashboard/settings" className={BTN_PRIMARY}>Workspace settings</Link>
          <Button variant="link" type="button" onClick={() => setStep("repos")}>Deploy bots to a repository</Button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <header className="space-y-2 border-b border-line pb-6">
        <p className="font-mono text-xs text-muted">Guided Setup Wizard</p>
        <h1 className="font-display text-4xl text-ink">
          Set up your workspace
        </h1>
        <p className="text-sm text-muted max-w-2xl">
          Connect the GitHub App, add a provider key, and deploy bots to your first repository.
        </p>
      </header>

      {/* Stepper */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="tablist" aria-label="Setup steps">
        {STEP_TABS.map((t) => {
          const Icon = t.icon;
          const active = step === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={previewing || deploying}
              onClick={() => setStep(t.id)}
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

      {canCloseTabBanner && (
        <div role="status" className="rounded-xl border border-ok/40 bg-ok/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink">
          <span><strong>Done!</strong> Your GitHub App installation is connected. You can close this tab and return to your original RepoHive tab.</span>
          <Button variant="secondary" size="sm" className="min-h-[44px]" type="button" onClick={() => window.close()}>
            Close tab
          </Button>
        </div>
      )}
      {waitingGithubInstall && (
        <div role="status" className="rounded-xl border border-line-strong bg-stone px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink">
          <span>Waiting for GitHub App installation in the new tab. This page will refresh automatically once you finish.</span>
          <Button variant="secondary" size="sm" className="min-h-[44px]" type="button" onClick={() => { setWaitingGithubInstall(false); void refreshAll(true); }}>
            Check now
          </Button>
        </div>
      )}
      {shownBanner && (
        <div role="status" className="rounded-lg border border-ok/30 bg-ok/10 px-4 py-3 text-sm text-ok">
          {shownBanner}
          {installedRepoCount !== undefined && !banner && (
            <>
              {" "}
              <Button variant="link" type="button" onClick={() => setStep("repos")}>Choose repositories</Button>
            </>
          )}
        </div>
      )}

      {activationOutcome}

      {/* STEP 1: Connect GitHub */}
      {step === "github" && (
        <div className="space-y-6">
          {!status && (
            <div role="status" className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
              {statusLoadFailed ? (
                <>
                  Could not load GitHub setup.{" "}
                  <Button variant="link" type="button" onClick={() => void refreshConnection()}>Try again</Button>
                </>
              ) : "Loading GitHub setup…"}
            </div>
          )}
          {!viewer.canManageRepositories && <p role="status" className="text-sm text-muted">Only a workspace owner or admin can connect or change the GitHub App.</p>}
          {(showInstall || installations.length > 0) && (
            <section className="rounded-xl border border-line bg-surface p-4 sm:p-6 space-y-4">
              {showInstall && (
                <>
                  <h2 className="font-semibold text-base text-ink">Install RepoHive GitHub App</h2>
                  <p className="text-sm text-muted">Choose which repositories RepoHive can access on your GitHub account or organization.</p>
                  {installUrl ? (
                    <a href={installUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => { if (installUrl && openExternalFlowTab(installUrl)) { e.preventDefault(); setWaitingGithubInstall(true); } }} className={BTN_PRIMARY}>Install GitHub App</a>
                  ) : (
                    <div className="space-y-2">
                      <Button variant="primary" className="min-h-11 whitespace-nowrap w-full sm:w-auto" type="button" disabled>Install GitHub App</Button>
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
                  <Link href="/dashboard/settings?tab=github" className="text-sm underline">Manage installations and sync repositories</Link>
                </div>
              )}
            </section>
          )}

          {selfHosted && viewer.canManageRepositories && (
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
                      className="rh-input rh-width-full"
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
                      className="rh-input rh-width-full rh-font-mono"
                    />
                  </div>
                </div>
                <Button
                  variant="primary"
                  className="min-h-11 whitespace-nowrap w-full sm:w-auto"
                  type="button"
                  onClick={handleManifestRegister}
                >
                  Register GitHub App via Manifest
                </Button>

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
                      className="rh-input rh-width-full rh-font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="gh-app-slug" className="block text-xs font-medium">App Slug</label>
                    <input
                      id="gh-app-slug"
                      value={manualSlug}
                      onChange={(e) => setManualSlug(e.target.value)}
                      placeholder="repohive-bot"
                      className="rh-input rh-width-full rh-font-mono"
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
                    className="rh-input rh-width-full rh-font-mono"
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
                    className="rh-input rh-width-full rh-font-mono rh-text-xs"
                  />
                </div>
                <div className={ACTION_BAR}>
                  <Button variant="secondary" className="min-h-11 whitespace-nowrap w-full sm:w-auto" type="submit">
                    Save GitHub credentials
                  </Button>
                </div>
              </form>
            </div>
          )}
          {status && (
            <div className="rh-display-flex-row rh-justify-end">
              <Button variant="primary" className="min-h-11 whitespace-nowrap w-full sm:w-auto" type="button" onClick={() => setStep("llm")}>Next: LLM Keys →</Button>
            </div>
          )}
        </div>
      )}

      {/* STEP 2: LLM / BYOK */}
      {step === "llm" && (
        <form
          onSubmit={handleSaveLlm}
          className="rounded-xl border border-line bg-surface p-4 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold text-base text-ink">LLM Routing &amp; BYOK Keys</h2>
                {status?.llm_configured && (
                  <span className="px-2 py-0.5 rounded-full bg-ok/10 border border-ok/30 font-mono text-[11px] text-ok">
                    Connected
                  </span>
                )}
              </div>
              <p className="text-sm text-muted">
                Add your own OpenAI, Anthropic, or OpenRouter API key. Keys are encrypted at rest.
              </p>
            </div>
            <span className="font-mono text-[11px] uppercase px-2 py-1 rounded bg-stone text-muted">Bring Your Own Key</span>
          </div>

          {/* Item 7: Per-provider BYOK status chips, remove key, small-model warning, inline test result */}
          {(() => {
            const providers = (settings as { providers?: ProviderStatusDTO[] } | null)?.providers;
            const rows: ProviderStatusDTO[] = providers && providers.length > 0
              ? providers
              : [
                  { provider: "openai", configured: Boolean(settings?.openai_configured), status: settings?.openai_configured ? "saved" : "not_set", key_hint: settings?.openai_key_hint },
                  { provider: "anthropic", configured: Boolean(settings?.anthropic_configured), status: settings?.anthropic_configured ? "saved" : "not_set", key_hint: settings?.anthropic_key_hint },
                  { provider: "openrouter", configured: Boolean(settings?.openrouter_configured), status: settings?.openrouter_configured ? "saved" : "not_set", key_hint: settings?.openrouter_key_hint },
                ];
            const modelWarn =
              (settings as { default_model_warning?: string | null } | null)?.default_model_warning ||
              (/mini|haiku|nano/i.test(defaultModel)
                ? "Small models (like mini/haiku) may produce incomplete patches on complex fixes. Consider a stronger model for /fix and /build."
                : null);
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {rows.map((p) => (
                    <div key={p.provider} className="rounded-lg border border-line bg-paper p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold uppercase text-ink">{p.provider}</span>
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[10px] border ${
                            p.status === "verified"
                              ? "bg-ok/10 border-ok/30 text-ok"
                              : p.status === "failed"
                                ? "bg-accent/10 border-accent/30 text-accent-deep"
                                : p.configured
                                  ? "bg-stone border-line text-ink"
                                  : "bg-surface border-line text-muted"
                          }`}
                        >
                          {p.status === "verified"
                            ? "Verified"
                            : p.status === "failed"
                              ? "Failed"
                              : p.configured
                                ? `Saved ${p.key_hint || (p.last4 ? `••••${p.last4}` : "")}`
                                : "Not set"}
                        </span>
                      </div>
                      {p.verified_at && (
                        <p className="text-[11px] text-muted">
                          Verified {new Date(p.verified_at).toLocaleString()}
                        </p>
                      )}
                      {p.last_error && (
                        <p className="text-[11px] text-accent-deep break-words">{p.last_error}</p>
                      )}
                      {p.configured && (
                        <button
                          type="button"
                          disabled={removingProvider === p.provider}
                          onClick={async () => {
                            setRemovingProvider(p.provider);
                            try {
                              await deleteLlmProviderKey(p.provider);
                              setBanner(`Removed ${p.provider} API key.`);
                              await refreshAll(true);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : `Could not remove ${p.provider} key.`);
                            } finally {
                              setRemovingProvider(null);
                            }
                          }}
                          className="text-[11px] text-accent hover:underline"
                        >
                          {removingProvider === p.provider ? "Removing..." : "Remove key"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {modelWarn && (
                  <div role="status" className="rounded-lg border border-warn/40 bg-warn/10 px-3.5 py-2.5 text-xs text-ink">
                    <strong>Model tip:</strong> {modelWarn}
                  </div>
                )}
                {llmTestResult && (
                  <div
                    role="status"
                    className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                      llmTestResult.ok
                        ? "border-ok/30 bg-ok/10 text-ink"
                        : "border-accent/40 bg-accent/10 text-accent-deep"
                    }`}
                  >
                    <strong className="uppercase font-mono">{llmTestResult.provider}</strong>: {llmTestResult.message} ({llmTestResult.at})
                  </div>
                )}
              </div>
            );
          })()}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="llm-model" className="block text-sm font-medium">Default model</label>
              <Select
                id="llm-model"
                aria-label="Default model"
                emptyMessage="No models available"
                fullWidth
                value={defaultModel}
                onValueChange={(v) => { if (v) setDefaultModel(v); }}
                options={[
                  { value: "openai/gpt-4o-mini", label: "openai/gpt-4o-mini" },
                  { value: "openai/gpt-4o", label: "openai/gpt-4o" },
                  { value: "anthropic/claude-3-5-sonnet", label: "anthropic/claude-3-5-sonnet" },
                  { value: "openrouter/anthropic/claude-3.5-sonnet", label: "openrouter/anthropic/claude-3.5-sonnet" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="test-provider" className="block text-sm font-medium">Verify provider</label>
              <div className="flex flex-col min-[400px]:flex-row gap-2">
                <Select
                  id="test-provider"
                  aria-label="Verify provider"
                  emptyMessage="No providers available"
                  size="lg"
                  fullWidth
                  className="min-[400px]:flex-1"
                  value={testProvider}
                  onValueChange={(v) => { if (v) setTestProvider(v as typeof testProvider); }}
                  options={[
                    { value: "openai", label: "OpenAI" },
                    { value: "anthropic", label: "Anthropic" },
                    { value: "openrouter", label: "OpenRouter" },
                  ]}
                />
                <Button
                  variant="secondary"
                  className="min-h-11 whitespace-nowrap w-full sm:w-auto shrink-0 min-[400px]:w-auto"
                  type="button"
                  onClick={handleTestLlm}
                >
                  Test Connection
                </Button>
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
                  className="rh-input rh-width-full rh-font-mono"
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
                  className="rh-input rh-width-full rh-font-mono"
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
                  className="rh-input rh-width-full rh-font-mono"
                />
              </div>
            </div>
          )}


          <div className={ACTION_BAR}>
            <Button variant="ghost" className="min-h-11 whitespace-nowrap w-full sm:w-auto" type="button" onClick={() => setStep("github")}>
              ← Back
            </Button>
            <div className={ACTION_GROUP}>
              <Button variant="secondary" className="min-h-11 whitespace-nowrap w-full sm:w-auto" type="submit">
                Save LLM settings
              </Button>
              <Button variant="primary" className="min-h-11 whitespace-nowrap w-full sm:w-auto" type="button" onClick={() => setStep("repos")}>
                Next: Repos &amp; Bots →
              </Button>
            </div>
          </div>
        </form>
      )}

      {/* STEP 3: Repos, Bots & Guardrails */}
      {step === "repos" && !preview && (
        <fieldset disabled={previewing || deploying} className="rounded-xl border border-line bg-surface p-4 sm:p-8 space-y-6">
          <p className="text-sm text-muted">GitHub access lets RepoHive discover repositories. Choose one to configure and activate. Discovery does not activate bots.</p>
          {allowanceGuidance && (
            <p role="status" data-testid="setup-allowance-guidance" className="rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink">
              {allowanceGuidance}
              {capacity?.cloud && capacity.plan === "FREE" && repos.some(repo => repo.is_private) && (
                <>
                  {" "}Private repositories need a paid plan.{" "}
                  <Link href="/dashboard/billing" className="text-accent-deep underline">View plans</Link>
                </>
              )}
            </p>
          )}
          {!viewer.canManageRepositories && <p role="status" className="text-sm text-muted">Repository activation requires a workspace owner or admin in an active workspace.</p>}
          <RepositoryCapacityState capacity={capacity} loading={connectionLoading}
            onRefresh={() => void refreshConnection()} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-1.5">
              <label htmlFor="select-repo" className="block text-sm font-medium">
                Target repository
              </label>
              <Select
                id="select-repo"
                aria-label="Target repository"
                placeholder="Choose a repository"
                emptyMessage={connectionLoading ? "Loading repositories…" : inventoryUnavailable
                  ? "Repositories unavailable" : "No repositories discovered yet"}
                disabled={connectionLoading || inventoryUnavailable}
                fullWidth
                searchable={orderedRepos.length > 6}
                value={selectedRepoId || null}
                onValueChange={(v) => { setSelectedRepoId(v ?? ""); clearPreview(); }}
                options={orderedRepos.map((r) => ({
                  value: r.id,
                  label: `${r.full_name} · ${r.is_private ? "private" : "public"} · ${
                    !r.enabled
                      ? "Not activated"
                      : !liveInstallations.has(r.installation_id)
                        ? "Activated · GitHub access unavailable"
                        : r.paused
                          ? "Paused"
                          : "Activated"
                  }${
                    !r.enabled && snapshot && repositoryHoldLabel(repositoryActivationHold(snapshot, r))
                      ? ` · ${repositoryHoldLabel(repositoryActivationHold(snapshot, r))}`
                      : ""
                  }`,
                }))}
              />
              {inventoryUnavailable && <p role="alert" className="text-sm text-accent-deep">
                Could not load GitHub repositories.{" "}
                <Button variant="link" type="button" onClick={() => void refreshConnection()}>Retry</Button>
              </p>}
              {activationHold === "limit_reached" && <p role="status" className="text-sm text-accent-deep">There is no slot for a new repository. Existing eligible repositories can still be configured.</p>}
              {activationHold === "over_limit" && <p role="status" className="text-sm text-accent-deep">
                This workspace is above its plan allowance.{" "}
                <Link href="/dashboard/repos" className="underline">Manage activated repositories</Link>
                {" "}or <Link href="/dashboard/billing" className="underline">view plans</Link> before configuring repositories.
              </p>}
              {activationHold === "private_plan" && <p role="status" className="text-sm text-accent-deep">
                Your Cloud plan does not support configuring private repositories.{" "}
                <Link href="/dashboard/billing" className="underline">View plans</Link>
              </p>}
              {activationHold === "installation_unavailable" && <p role="status" className="text-sm text-accent-deep">This GitHub installation is unavailable. Ask an owner or admin to check GitHub Settings.</p>}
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
                className="rh-checkbox rh-cursor-pointer"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-sm font-medium">Enable agents ({enabledAgents.length} selected)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {ALL_AGENTS.map((a) => {
                const ent = isAgentEntitled(a.id);
                const checked = ent.allowed && enabledAgents.includes(a.id);
                return (
                  <label
                    key={a.id}
                    className={`rounded-lg border p-3 flex items-start gap-2.5 transition-colors ${
                      !ent.allowed
                        ? "border-line bg-stone/50 opacity-70 cursor-not-allowed"
                        : checked
                          ? "cursor-pointer border-ink bg-paper"
                          : "cursor-pointer border-line bg-surface opacity-75"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!ent.allowed}
                      onChange={() => toggleAgent(a.id)}
                      className="rh-checkbox"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-ink">{a.label}</span>
                        {!ent.allowed && (
                          <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-surface border border-line text-muted">
                            {ent.requiredPlan}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted leading-snug">{a.desc}</div>
                      {!ent.allowed && (
                        <Link
                          href="/dashboard/billing"
                          className="inline-block mt-1 text-[11px] font-medium text-accent hover:underline"
                        >
                          Upgrade to unlock →
                        </Link>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-paper p-3">
            <div className="text-xs text-muted">
              Missing a repository? Update your GitHub App installation access or re-sync.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {installations[0] && (
                <a
                  href={
                    (installations[0] as { configure_url?: string | null }).configure_url ||
                    `https://github.com/settings/installations/${installations[0].github_id}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="rh-button rh-button-secondary rh-button-sm min-h-[44px]"
                >
                  Manage GitHub App repository access
                </a>
              )}
              <Button
                variant="secondary"
                size="sm"
                className="min-h-[44px]"
                type="button"
                disabled={syncingRepos}
                onClick={async () => {
                  setSyncingRepos(true);
                  try {
                    await syncGithubInstallations();
                    setBanner("Re-synced repositories from GitHub.");
                    await refreshAll(true);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Could not re-sync repositories.");
                  } finally {
                    setSyncingRepos(false);
                  }
                }}
              >
                {syncingRepos ? "Syncing..." : "Re-sync repositories"}
              </Button>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-medium">Stack preset</div>
              <Button
                variant="secondary"
                size="sm"
                className="min-h-[44px]"
                type="button"
                disabled={!selectedRepoId || detectingStack}
                onClick={() => void runDetectStack(selectedRepoId, false)}
              >
                {detectingStack ? "Detecting stack..." : "Auto-detect stack"}
              </Button>
            </div>
            {detectedStack && (
              <div className="rounded-lg border border-ok/30 bg-ok/5 p-3 text-xs space-y-1.5">
                <div className="font-medium text-ink">
                  Detected <span className="font-mono">{detectedStack.stack}</span> · image{" "}
                  <span className="font-mono">{detectedStack.base_image}</span>
                  {detectedStack.setup_commands.length > 0
                    ? ` · setup: ${detectedStack.setup_commands.join(" && ")}`
                    : " · no setup commands needed"}
                </div>
                {detectedStack.reasons.length > 0 && (
                  <ul className="list-disc pl-4 text-muted space-y-0.5">
                    {detectedStack.reasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="rh-display-flex-row rh-flex-wrap rh-gap-8">
              {PRESETS.map((p) => (
                <Button
                  variant={stackPreset === p.id ? "primary" : "default"}
                  size="sm"
                  key={p.id}
                  type="button"
                  onClick={() => selectPreset(p.id)}
                >
                  {p.label}
                </Button>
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
                className="rh-input rh-width-full rh-font-mono rh-text-xs"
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
                className="rh-input rh-width-full rh-font-mono rh-text-xs"
              />
              <label htmlFor="deny-paths" className="block text-xs font-medium pt-2">
                Denied path globs
              </label>
              <input
                id="deny-paths"
                value={denyPaths}
                onChange={(e) => setDenyPaths(e.target.value)}
                className="rh-input rh-width-full rh-font-mono rh-text-xs"
              />
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoMerge}
                  onChange={(e) => setAutoMerge(e.target.checked)}
                  className="rh-checkbox"
                />
                Allow auto-merge for verified safe paths
              </label>
              <input
                aria-label="Auto-merge paths"
                value={autoMergePaths}
                disabled={!autoMerge}
                onChange={(e) => setAutoMergePaths(e.target.value)}
                className="rh-input rh-width-full rh-text-xs rh-font-mono"
              />
            </div>
          </div>

          <div className={ACTION_BAR}>
            <Button variant="ghost" className="min-h-11 whitespace-nowrap w-full sm:w-auto" type="button" onClick={() => setStep("llm")}>
              ← Back
            </Button>
            <Button
              variant="primary"
              className="min-h-11 whitespace-nowrap w-full sm:w-auto"
              type="button"
              disabled={!selectionReady || previewing || deploying}
              onClick={() => void generatePreview()}
            >
              {previewing ? "Generating preview…" : "Preview .agents/ files →"}
            </Button>
          </div>
        </fieldset>
      )}

      {/* Review the repository configuration before deployment. */}
      {step === "repos" && preview && (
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
            <div className="rh-display-flex-row rh-flex-wrap rh-gap-8">
              <Button variant="ghost" className="min-h-11 whitespace-nowrap w-full sm:w-auto" type="button" disabled={deploying} onClick={clearPreview}>
                Change selection
              </Button>
              <Button
                variant="primary"
                className="min-h-11 whitespace-nowrap w-full sm:w-auto sm:px-5"
                type="button"
                disabled={deploying || !selectionReady || previewRequest?.repoId !== selectedRepoId}
                onClick={handleDeployBots}
              >
                <Rocket className="h-4 w-4" />
                {deploying ? "Deploying bots…" : selectedRepo?.enabled ? "Deploy configuration" : "Deploy & Activate Bots"}
              </Button>
            </div>
          </div>

          {preview && preview.files.length > 0 && (
            <div className="space-y-3">
              <div className="rh-display-flex-row rh-flex-wrap rh-gap-6">
                {preview.files.map((f, idx) => (
                  <Button
                    variant={activeFileIdx === idx ? "primary" : "default"}
                    size="sm"
                    className="max-w-full break-all font-mono"
                    key={f.path}
                    type="button"
                    onClick={() => setActiveFileIdx(idx)}
                  >
                    {f.path}
                  </Button>
                ))}
              </div>
              {preview.files[activeFileIdx]?.path.endsWith("environment.json") ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted">
                    <span>You can edit <code className="font-mono">.agents/environment.json</code> before deploying.</span>
                    {editedEnvJson !== null && (
                      <button
                        type="button"
                        onClick={() => { setEditedEnvJson(null); setEnvJsonError(null); }}
                        className="text-accent hover:underline"
                      >
                        Reset to generated
                      </button>
                    )}
                  </div>
                  <textarea
                    aria-label="Edit environment.json"
                    rows={14}
                    value={editedEnvJson ?? preview.files[activeFileIdx]?.content ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditedEnvJson(val);
                      try {
                        JSON.parse(val);
                        setEnvJsonError(null);
                      } catch (err) {
                        setEnvJsonError(err instanceof Error ? err.message : "Invalid JSON");
                      }
                    }}
                    className="rh-input rh-width-full font-mono text-xs bg-panel text-panel-fg p-3 leading-relaxed"
                  />
                  {envJsonError && (
                    <p role="alert" className="text-xs text-accent-deep">Invalid JSON: {envJsonError}</p>
                  )}
                </div>
              ) : (
                <pre className="rounded-lg bg-panel text-panel-fg p-4 text-xs overflow-x-auto max-h-96 leading-relaxed">
                  <code>{preview.files[activeFileIdx]?.content}</code>
                </pre>
              )}
            </div>
          )}

          <div className={ACTION_BAR}>
            <Button variant="ghost" className="min-h-11 whitespace-nowrap w-full sm:w-auto" type="button" disabled={deploying} onClick={clearPreview}>
              ← Edit guardrails
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function GuidedSetupPage() {
  const { session } = useAuth();
  const viewer = workspaceViewer(session);
  if (!viewer) return <p role="status">Waiting for a workspace session…</p>;
  return (
    <Suspense fallback={<p role="status">Loading setup…</p>}>
      <GuidedSetup key={viewer.key} viewer={viewer} />
    </Suspense>
  );
}
