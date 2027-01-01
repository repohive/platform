import { isAdminHost } from "./host";
import { workspaceOAuthReturnPath } from "./return-path";
import type { components } from "./api-types";
import {
  type AgentRun,
  type Entitlements,
  type Plan,
  type PlanItem,
  type RepoPolicy,
  type Repository,
  type RunStep,
  type UsageView,
} from "./demo-data";
export type { Repository } from "./demo-data";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "";

const TOKEN_STORAGE_KEY = "repohive_access_token";

function onAdminHost() {
  return typeof window !== "undefined" && isAdminHost(window.location.hostname);
}

export function getStoredToken(): string | null {
  // RH-08: Session auth uses the HttpOnly repohive_session cookie exclusively.
  return null;
}

export function setStoredToken(_token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    // Always purge any legacy localStorage token; never persist session tokens in localStorage.
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export interface ApiResult<T> {
  data: T;
  demo: boolean;
  error?: string;
}

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  github_login?: string | null;
  avatar_url?: string | null;
  created_at: string;
}

type TenantResponse = components["schemas"]["TenantDTO"];
export type TenantDTO = Omit<TenantResponse, "suspended"> & { suspended?: boolean };

export type SetupStepDTO = components["schemas"]["SetupStepDTO"];
export type SetupItemDTO = components["schemas"]["SetupItemDTO"];
type SetupStatusResponse = components["schemas"]["SetupStatusDTO"];
export type SetupStatusDTO = Omit<SetupStatusResponse, "items"> & { items?: SetupItemDTO[] };

export function isSelfHostedSetup(status: SetupStatusDTO, tenantMode?: TenantDTO["mode"]): boolean {
  // Older setup endpoints only identify the deployment mode in the authenticated session.
  return status.self_hosted ?? (tenantMode === "SELF_HOSTED");
}

export function githubInstallUrl(status: SetupStatusDTO, selfHosted: boolean) {
  if (selfHosted && status.github_app_slug) {
    return status.github_install_url || `https://github.com/apps/${encodeURIComponent(status.github_app_slug)}/installations/new`;
  }
  return status.cloud_github_app_configured !== false ? status.github_install_url : null;
}

export const SETUP_UPDATED_EVENT = "repohive:setup-updated";

export function notifySetupUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SETUP_UPDATED_EVENT));
  }
}

export interface AuthResponseDTO {
  is_admin?: boolean;
  is_super_admin?: boolean;
  user: UserDTO;
  tenant: TenantDTO;
  role: string;
  access_token?: string | null;
  onboarding: SetupStatusDTO;
}

export interface WorkspaceSettingsDTO {
  tenant_id: string;
  github_app_id?: string | null;
  github_app_slug?: string | null;
  github_private_key_configured: boolean;
  github_private_key_hint?: string | null;
  github_webhook_secret_configured: boolean;
  github_webhook_secret_hint?: string | null;
  llm_mode: "byok";
  default_model: string;
  fallback_models: string[];
  openai_configured: boolean;
  openai_key_hint?: string | null;
  anthropic_configured: boolean;
  anthropic_key_hint?: string | null;
  openrouter_configured: boolean;
  openrouter_key_hint?: string | null;
  sandbox_driver: "docker" | "ecs" | "e2b" | "local";
  max_concurrency: number;
  self_dogfood_repo?: string | null;
  updated_at?: string | null;
}

export interface GitHubManifestResponse {
  action_url: string;
  state: string;
  manifest: Record<string, unknown>;
  manifest_json: string;
}

export interface LlmTestResponse {
  ok: boolean;
  provider: string;
  model: string;
  latency_ms: number;
  message: string;
}

export interface DeployBotsRequest {
  agents: Array<"triage" | "fix" | "review" | "rebase" | "bump_deps" | "plan" | "build">;
  stack_preset: "python-uv" | "node-pnpm" | "go" | "rust" | "custom";
  verify_commands?: string[];
  setup_command?: string | null;
  allow_paths?: string[];
  deny_paths?: string[];
  auto_merge_enabled?: boolean;
  auto_merge_paths?: string[];
  self_dogfood?: boolean;
  dry_run: boolean;
}

export interface DeployBotsResponse {
  repo_id: string;
  full_name: string;
  dry_run: boolean;
  status: string;
  pr_url?: string | null;
  branch: string;
  self_dogfood: boolean;
  policy: Record<string, unknown>;
  environment: Record<string, unknown>;
  files: Array<{ path: string; content: string }>;
  message: string;
}

export interface ContactResponse {
  id: string;
  status: string;
  created_at: string;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken() || (onAdminHost() ? null : process.env.NEXT_PUBLIC_API_TOKEN);
  return fetchJson<T>(`${API_BASE}${path}`, init, token);
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly detail?: unknown) {
    super(message);
    this.name = "ApiError";
  }
}

export async function fetchJson<T>(url: string, init?: RequestInit, token?: string | null): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, credentials: "include", cache: "no-store" });
  } catch (err) {
    if (init?.signal?.aborted) throw err;
    throw new ApiError("Unable to reach the server.", 0);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const detail = body?.detail;
    let message = res.statusText || "Request failed";
    if (typeof detail === "string") message = detail;
    if (Array.isArray(detail)) message = detail.map(item => item.msg).filter(Boolean).join(", ") || message;
    throw new ApiError(message, res.status, detail);
  }
  if (res.status === 204) return undefined as T;
  try {
    return await res.json() as T;
  } catch (err) {
    if (init?.signal?.aborted) throw err;
    throw new ApiError("The server returned an unreadable response.", res.status);
  }
}

// --- Auth ---

const AUTH_ME_CACHE_TTL_MS = 3_000;
let authMeInFlight: Promise<AuthResponseDTO> | null = null;
let authMeCached: { value: AuthResponseDTO; at: number } | null = null;

const ENTITLEMENTS_CACHE_TTL_MS = 3_000;
let entitlementsInFlight: Promise<EntitlementsResponseDTO> | null = null;
let entitlementsCached: { value: EntitlementsResponseDTO; at: number } | null = null;

export function invalidateAuthCache(): void {
  authMeInFlight = null;
  authMeCached = null;
}

export function invalidateEntitlementsCache(): void {
  entitlementsInFlight = null;
  entitlementsCached = null;
}

export async function authSignup(payload: {
  email: string;
  password: string;
  name: string;
  workspace_name?: string;
}): Promise<AuthResponseDTO> {
  invalidateAuthCache();
  invalidateEntitlementsCache();
  const data = await requestJson<AuthResponseDTO>("/api/v1/auth/signup", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  authMeCached = { value: data, at: Date.now() };
  return data;
}

export async function authLogin(payload: {
  email: string;
  password: string;
}): Promise<AuthResponseDTO> {
  invalidateAuthCache();
  invalidateEntitlementsCache();
  const data = await requestJson<AuthResponseDTO>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  authMeCached = { value: data, at: Date.now() };
  return data;
}

export async function authLogout(): Promise<void> {
  invalidateAuthCache();
  invalidateEntitlementsCache();
  try {
    await requestJson("/api/v1/auth/logout", { method: "POST" });
  } finally {
    setStoredToken(null);
  }
}

export async function resendVerificationEmail(): Promise<{ sent?: boolean; detail?: string }> {
  return requestJson<{ sent?: boolean; detail?: string }>("/api/v1/auth/resend-verification", {
    method: "POST",
  });
}

async function fetchAuthMeUncached(): Promise<AuthResponseDTO> {
  const path = "/api/v1/auth/me";
  if (onAdminHost() && getStoredToken()) {
    // The shared cookie may have changed since an older client saved a bearer.
    // Only consult that bearer if Core has no authenticated cookie session.
    try {
      const session = await fetchJson<AuthResponseDTO>(`${API_BASE}${path}`);
      setStoredToken(null);
      return session;
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) throw err;
    }
  }
  return requestJson<AuthResponseDTO>(path);
}

export async function authMe(options?: { force?: boolean }): Promise<AuthResponseDTO> {
  const force = options?.force === true;
  const now = Date.now();
  if (!force && authMeCached && now - authMeCached.at < AUTH_ME_CACHE_TTL_MS) {
    return authMeCached.value;
  }
  if (!force && authMeInFlight) {
    return authMeInFlight;
  }
  const req = fetchAuthMeUncached()
    .then((res) => {
      authMeCached = { value: res, at: Date.now() };
      return res;
    })
    .finally(() => {
      if (authMeInFlight === req) authMeInFlight = null;
    });
  authMeInFlight = req;
  return req;
}

export function getGithubOAuthStartUrl(nextPath = "/dashboard"): string {
  const adminHost = onAdminHost();
  const params = new URLSearchParams({ next_path: adminHost ? nextPath : workspaceOAuthReturnPath(nextPath) });
  if (adminHost) {
    params.set("return_to", new URL(nextPath, window.location.origin).href);
  }
  return `${API_BASE}/api/v1/auth/github/start?${params}`;
}

// --- Guided Setup & Workspace Settings ---

export async function fetchSetupStatus(): Promise<SetupStatusDTO> {
  return requestJson<SetupStatusDTO>("/api/v1/setup/status");
}

export async function syncGithubInstallations(): Promise<components["schemas"]["GitHubSyncResult"]> {
  return requestJson("/api/v1/setup/github-sync", { method: "POST" });
}

export async function createGithubManifest(payload: {
  app_name: string;
  public_url?: string;
  is_public?: boolean;
}): Promise<GitHubManifestResponse> {
  return requestJson<GitHubManifestResponse>("/api/v1/setup/github-manifest", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchWorkspaceSettings(): Promise<WorkspaceSettingsDTO> {
  return requestJson<WorkspaceSettingsDTO>("/api/v1/settings");
}

export async function updateGithubSettings(payload: {
  github_app_id?: string | null;
  github_app_slug?: string | null;
  github_private_key_pem?: string | null;
  github_webhook_secret?: string | null;
}): Promise<WorkspaceSettingsDTO> {
  return requestJson<WorkspaceSettingsDTO>("/api/v1/settings/github", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function updateLlmSettings(payload: {
  llm_mode: "byok";
  default_model: string;
  fallback_models: string[];
  openai_api_key?: string | null;
  anthropic_api_key?: string | null;
  openrouter_api_key?: string | null;
}): Promise<WorkspaceSettingsDTO> {
  return requestJson<WorkspaceSettingsDTO>("/api/v1/settings/llm", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function updateRuntimeSettings(payload: {
  sandbox_driver: "docker" | "ecs" | "e2b" | "local";
  max_concurrency: number;
}): Promise<WorkspaceSettingsDTO> {
  return requestJson<WorkspaceSettingsDTO>("/api/v1/settings/runtime", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function testLlmSettings(payload: {
  provider: "openai" | "anthropic" | "openrouter";
  model?: string;
}): Promise<LlmTestResponse> {
  return requestJson<LlmTestResponse>("/api/v1/settings/llm/test", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export type ExtendedDeployBotsRequest = Omit<DeployBotsRequest, "stack_preset"> & {
  stack_preset: "node-npm" | "node-pnpm" | "node-yarn" | "node-bun" | "python-uv" | "go" | "rust" | "custom";
  base_image?: string | null;
  setup_commands?: string[] | null;
  network_allowlist?: string[] | null;
  verify_setup?: string | null;
  environment_json?: Record<string, unknown> | null;
};

export async function deployRepoBots(
  repoId: string,
  payload: ExtendedDeployBotsRequest
): Promise<DeployBotsResponse> {
  return requestJson<DeployBotsResponse>(`/api/v1/repos/${repoId}/deploy-bots`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deactivateRepository(repoId: string): Promise<Repository> {
  return requestJson<Repository>(`/api/v1/repos/${encodeURIComponent(repoId)}/activation`, {
    method: "PATCH",
    body: JSON.stringify({ enabled: false } satisfies components["schemas"]["RepositoryDeactivation"]),
  });
}

// --- Public Contact ---

export async function submitContactForm(payload: {
  name: string;
  email: string;
  company?: string;
  topic: string;
  message: string;
}): Promise<ContactResponse> {
  return requestJson<ContactResponse>("/api/v1/public/contact", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// --- Operational Dashboard ---

export async function fetchRuns(params?: {
  status?: string;
  agent?: string;
  repo_id?: string;
}): Promise<ApiResult<AgentRun[]>> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.agent) qs.set("agent", params.agent);
  if (params?.repo_id) qs.set("repo_id", params.repo_id);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const data = await requestJson<AgentRun[]>(`/api/v1/runs${suffix}`);
  return { data, demo: false };
}

export async function fetchRunDetail(
  id: string
): Promise<ApiResult<{ run: AgentRun; steps: RunStep[] }>> {
  const [run, steps] = await Promise.all([
    requestJson<AgentRun>(`/api/v1/runs/${id}`),
    requestJson<RunStep[]>(`/api/v1/runs/${id}/steps`),
  ]);
  return { data: { run, steps }, demo: false };
}

export async function triggerManualRun(
  payload: components["schemas"]["ManualRun"]
): Promise<AgentRun> {
  return requestJson<AgentRun>("/api/v1/runs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchRepos(): Promise<ApiResult<Repository[]>> {
  const data = await requestJson<Repository[]>("/api/v1/repos");
  return { data, demo: false };
}

export async function fetchRepoPolicy(repoId: string): Promise<ApiResult<RepoPolicy>> {
  const data = await requestJson<RepoPolicy>(`/api/v1/repos/${repoId}/policy`);
  return { data, demo: false };
}

export async function saveRepoPolicy(
  repoId: string,
  policy: RepoPolicy
): Promise<RepoPolicy> {
  return requestJson<RepoPolicy>(`/api/v1/repos/${repoId}/policy`, {
    method: "PUT",
    body: JSON.stringify(policy),
  });
}

export async function fetchPlans(): Promise<ApiResult<PlanItem[]>> {
  const data = await requestJson<PlanItem[]>("/api/v1/plans");
  return { data, demo: false };
}

export async function createPlanItem(
  payload: components["schemas"]["PlanCreate"]
): Promise<PlanItem> {
  return requestJson<PlanItem>("/api/v1/plans", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updatePlanItem(
  planId: string,
  patch: components["schemas"]["PlanPatch"]
): Promise<PlanItem> {
  return requestJson<PlanItem>(`/api/v1/plans/${planId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function fetchUsage(): Promise<ApiResult<UsageView>> {
  const data = await requestJson<UsageView>("/api/v1/usage");
  return { data, demo: false };
}

export async function fetchBillingPlans(): Promise<
  ApiResult<Record<Plan, Entitlements>>
> {
  const data = await requestJson<Record<Plan, Entitlements>>(
    "/api/v1/billing/plans"
  );
  return { data, demo: false };
}

export async function startCheckout(
  plan: Plan
): Promise<components["schemas"]["BillingCheckout"]> {
  return requestJson<components["schemas"]["BillingCheckout"]>(
    "/api/v1/billing/checkout",
    {
      method: "POST",
      body: JSON.stringify({ plan }),
    }
  );
}

export async function openBillingPortal(): Promise<components["schemas"]["BillingCheckout"]> {
  return requestJson<components["schemas"]["BillingCheckout"]>(
    "/api/v1/billing/portal",
    { method: "POST" }
  );
}

export async function saveProviderKey(
  provider: string,
  key: string
): Promise<void> {
  await requestJson<void>("/api/v1/billing/provider-key", {
    method: "PUT",
    body: JSON.stringify({ provider, key }),
  });
}

export async function disableByok(): Promise<void> {
  await requestJson<void>("/api/v1/billing/provider-key", {
    method: "DELETE",
  });
}

// --- Control Plane, Entitlements, Logs, Rollbacks & Approvals ---

export type PlanTier = "FREE" | "PRO" | "TEAM" | "ENTERPRISE";

export interface ResolvedFeatureDTO {
  key: string;
  name: string;
  description: string;
  category: "agents" | "ops" | "governance";
  stage: "ga" | "beta_opt_in" | "allowlist_tenants" | "alpha";
  min_plan: PlanTier;
  required_plan: PlanTier;
  allowed: boolean;
  source: string;
  beta_eligible: boolean;
  beta_enabled: boolean;
  limit_value: number | null;
  upgrade_url: string;
}

export interface EntitlementsResponseDTO {
  tenant_id: string;
  plan: PlanTier;
  self_hosted: boolean;
  dev_plan_switch_enabled: boolean;
  limits: {
    max_repos: number;
    sandbox_minutes: number;
    log_retention_days: number;
    concurrency: number;
  };
  features: Record<string, ResolvedFeatureDTO>;
  feature_list: ResolvedFeatureDTO[];
  usage: {
    repos_count: number;
    sandbox_seconds: number;
    tokens_in: number;
    tokens_out: number;
    cost_usd: number;
  };
}

export interface LogEntryDTO {
  id: string;
  timestamp: string;
  level: "INFO" | "WARN" | "ERROR";
  source: "run" | "sandbox" | "step" | "control";
  run_id: string | null;
  repo_id: string | null;
  repo_full_name: string | null;
  agent: string | null;
  status: string | null;
  step_seq: number | null;
  kind: string;
  message: string;
  cost_tokens: number;
  metadata: Record<string, unknown>;
}

export interface WebhookDeliveryDTO {
  id: string;
  tenant_id: string;
  delivery_id: string;
  event: string;
  repo_full_name: string | null;
  status: string;
  payload_json: Record<string, unknown> | null;
  replayed_count: number;
  received_at: string;
}

export interface AuditLogDTO {
  id: string;
  tenant_id: string;
  actor_user_id: string | null;
  actor_email: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  summary: string;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface WriteActionReceiptDTO {
  id: string;
  tenant_id: string;
  run_id: string | null;
  repo_id: string;
  repo_full_name: string;
  action_type: "pr_opened" | "pr_merged" | "commit_pushed" | "policy_updated";
  pr_number: number | null;
  branch_name: string | null;
  base_sha: string | null;
  head_sha: string | null;
  merge_commit_sha: string | null;
  status: "active" | "rolled_back";
  rolled_back_at: string | null;
  rollback_pr_url: string | null;
  rollback_reason: string | null;
  created_at: string;
}

export interface PolicySnapshotDTO {
  id: string;
  tenant_id: string;
  repo_id: string;
  version: number;
  policy_json: Record<string, unknown>;
  created_by_email: string;
  note: string | null;
  created_at: string;
}

export interface KillSwitchStateDTO {
  active: boolean;
  reason: string | null;
  killed_at: string | null;
  default_require_approval: boolean;
}

export interface ApprovalItemDTO {
  run_id: string;
  repo_id: string;
  repo_full_name: string;
  agent: string;
  trigger: string;
  status: string;
  base_sha: string;
  summary: string;
  diff_summary: string;
  verify_passed: boolean;
  checks: string[];
  created_at: string;
  decision: "pending" | "approved" | "rejected";
  patch?: string | null;
  files_changed?: string[];
  model?: string | null;
  small_model_warning?: string | null;
  decision_note?: string | null;
}

export async function fetchEntitlements(options?: { force?: boolean }): Promise<EntitlementsResponseDTO> {
  const force = options?.force === true;
  const now = Date.now();
  if (!force && entitlementsCached && now - entitlementsCached.at < ENTITLEMENTS_CACHE_TTL_MS) {
    return entitlementsCached.value;
  }
  if (!force && entitlementsInFlight) {
    return entitlementsInFlight;
  }
  const req = requestJson<EntitlementsResponseDTO>("/api/v1/entitlements")
    .then((res) => {
      entitlementsCached = { value: res, at: Date.now() };
      return res;
    })
    .finally(() => {
      if (entitlementsInFlight === req) entitlementsInFlight = null;
    });
  entitlementsInFlight = req;
  return req;
}

export async function toggleBetaFeature(
  featureKey: string,
  enabled: boolean
): Promise<ResolvedFeatureDTO> {
  invalidateEntitlementsCache();
  return requestJson<ResolvedFeatureDTO>(
    `/api/v1/entitlements/beta/${encodeURIComponent(featureKey)}`,
    {
      method: "POST",
      body: JSON.stringify({ enabled }),
    }
  );
}

export async function devSwitchPlan(plan: PlanTier): Promise<EntitlementsResponseDTO> {
  invalidateAuthCache();
  invalidateEntitlementsCache();
  return requestJson<EntitlementsResponseDTO>("/api/v1/billing/dev-switch-plan", {
    method: "POST",
    body: JSON.stringify({ plan }),
  });
}

export async function seedDemoWorkspace(): Promise<{ seeded: boolean }> {
  return requestJson<{ seeded: boolean }>("/api/v1/controls/seed-demo", {
    method: "POST",
  });
}

export async function fetchLogs(params?: {
  repo_id?: string;
  agent?: string;
  level?: string;
  status?: string;
  run_id?: string;
  q?: string;
}): Promise<LogEntryDTO[]> {
  const qs = new URLSearchParams();
  if (params?.repo_id) qs.set("repo_id", params.repo_id);
  if (params?.agent) qs.set("agent", params.agent);
  if (params?.level) qs.set("level", params.level);
  if (params?.status) qs.set("status", params.status);
  if (params?.run_id) qs.set("run_id", params.run_id);
  if (params?.q) qs.set("q", params.q);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestJson<LogEntryDTO[]>(`/api/v1/logs${suffix}`);
}

export function getLogStreamUrl(): string {
  return `${API_BASE}/api/v1/logs/stream`;
}

export async function fetchWebhookDeliveries(): Promise<WebhookDeliveryDTO[]> {
  return requestJson<WebhookDeliveryDTO[]>("/api/v1/logs/webhooks");
}

export async function replayWebhook(deliveryId: string): Promise<WebhookDeliveryDTO> {
  return requestJson<WebhookDeliveryDTO>(
    `/api/v1/logs/webhooks/${encodeURIComponent(deliveryId)}/replay`,
    { method: "POST" }
  );
}

export async function fetchAuditLogs(q?: string): Promise<AuditLogDTO[]> {
  const suffix = q ? `?q=${encodeURIComponent(q)}` : "";
  return requestJson<AuditLogDTO[]>(`/api/v1/logs/audit${suffix}`);
}

export async function exportAuditLogs(format: "csv" | "json"): Promise<string> {
  const token = getStoredToken() || process.env.NEXT_PUBLIC_API_TOKEN;
  const res = await fetch(`${API_BASE}/api/v1/logs/audit/export?format=${format}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  return res.text();
}

export async function pauseRepository(repoId: string, reason: string): Promise<Repository> {
  return requestJson<Repository>(`/api/v1/repos/${repoId}/pause`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function resumeRepository(repoId: string): Promise<Repository> {
  return requestJson<Repository>(`/api/v1/repos/${repoId}/resume`, {
    method: "POST",
  });
}

export async function fetchPolicyHistory(repoId: string): Promise<PolicySnapshotDTO[]> {
  return requestJson<PolicySnapshotDTO[]>(`/api/v1/repos/${repoId}/policy/history`);
}

export async function restorePolicySnapshot(
  repoId: string,
  snapshotId: string
): Promise<PolicySnapshotDTO> {
  return requestJson<PolicySnapshotDTO>(
    `/api/v1/repos/${repoId}/policy/restore/${snapshotId}`,
    { method: "POST" }
  );
}

export async function fetchKillSwitch(): Promise<KillSwitchStateDTO> {
  return requestJson<KillSwitchStateDTO>("/api/v1/controls/kill-switch");
}

export async function updateKillSwitch(payload: {
  active: boolean;
  reason?: string;
  default_require_approval?: boolean;
}): Promise<KillSwitchStateDTO> {
  return requestJson<KillSwitchStateDTO>("/api/v1/controls/kill-switch", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchRollbacks(): Promise<WriteActionReceiptDTO[]> {
  return requestJson<WriteActionReceiptDTO[]>("/api/v1/rollbacks");
}

export async function executeRollback(
  receiptId: string,
  payload: {
    strategy?: "close_pr_delete_branch" | "revert_merged_pr" | "restore_policy";
    reason?: string;
  }
): Promise<WriteActionReceiptDTO> {
  return requestJson<WriteActionReceiptDTO>(`/api/v1/rollbacks/${receiptId}/execute`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchApprovals(status?: "pending" | "decided" | "all"): Promise<ApprovalItemDTO[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  return requestJson<ApprovalItemDTO[]>(`/api/v1/approvals${qs}`);
}

export async function decideApproval(
  runId: string,
  decision: "approve" | "reject",
  note = ""
): Promise<ApprovalItemDTO> {
  return requestJson<ApprovalItemDTO>(`/api/v1/approvals/${runId}/decision`, {
    method: "POST",
    body: JSON.stringify({ decision, note }),
  });
}

export interface MobilePushTokenDTO {
  id: string;
  platform: "ios" | "android" | string;
  device_name: string | null;
  token_preview: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface MobilePushTokenListDTO {
  count: number;
  enabled_count: number;
  devices: MobilePushTokenDTO[];
}

export async function fetchMobilePushTokens(): Promise<MobilePushTokenListDTO> {
  return requestJson<MobilePushTokenListDTO>("/api/v1/mobile/push-tokens");
}

export async function registerMobilePushToken(payload: {
  token: string;
  platform: "ios" | "android";
  device_name?: string;
}): Promise<MobilePushTokenDTO> {
  return requestJson<MobilePushTokenDTO>("/api/v1/mobile/push-tokens", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteMobilePushToken(params: {
  id?: string;
  token?: string;
}): Promise<{ deleted: number }> {
  const qs = new URLSearchParams();
  if (params.id) qs.set("id", params.id);
  if (params.token) qs.set("token", params.token);
  return requestJson<{ deleted: number }>(`/api/v1/mobile/push-tokens?${qs.toString()}`, {
    method: "DELETE",
  });
}

// --- Password Reset ---

export async function forgotPassword(
  email: string
): Promise<{ status: string; message: string }> {
  return requestJson<{ status: string; message: string }>(
    "/api/v1/auth/forgot-password",
    {
      method: "POST",
      body: JSON.stringify({ email }),
    }
  );
}

export async function resetPassword(
  token: string,
  new_password: string
): Promise<{ status: string }> {
  return requestJson<{ status: string }>("/api/v1/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, new_password }),
  });
}

// --- Team Members & Invites (RBAC) ---

export type TeamRole = "owner" | "maintainer" | "viewer";

export interface TeamMemberDTO {
  user_id: string;
  email: string;
  name: string;
  github_login?: string | null;
  avatar_url?: string | null;
  role: TeamRole | string;
}

export interface WorkspaceInviteDTO {
  id: string;
  email?: string | null;
  role: TeamRole | string;
  created_by_email: string;
  expires_at: string;
  accepted_at?: string | null;
  revoked_at?: string | null;
  created_at: string;
  invite_url?: string | null;
}

export interface TeamMembersResponseDTO {
  members: TeamMemberDTO[];
  invites: WorkspaceInviteDTO[];
}

export interface AcceptInviteResponseDTO {
  status: string;
  tenant_id: string;
  tenant_slug: string;
  role: string;
}

export async function fetchTeamMembers(): Promise<TeamMembersResponseDTO> {
  return requestJson<TeamMembersResponseDTO>("/api/v1/team/members");
}

export async function createTeamInvite(payload: {
  email?: string | null;
  role: TeamRole;
}): Promise<WorkspaceInviteDTO> {
  return requestJson<WorkspaceInviteDTO>("/api/v1/team/invites", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function revokeTeamInvite(inviteId: string): Promise<void> {
  await requestJson<void>(`/api/v1/team/invites/${inviteId}`, {
    method: "DELETE",
  });
}

export interface TeamInvitePreviewDTO {
  valid: boolean;
  email?: string;
  role?: string;
  workspace_name?: string;
  tenant_name?: string;
  tenant_slug?: string;
  expires_at?: string;
  detail?: string;
}

export async function previewTeamInvite(token: string): Promise<TeamInvitePreviewDTO> {
  return requestJson<TeamInvitePreviewDTO>(`/api/v1/team/invites/${encodeURIComponent(token)}`);
}

export async function acceptTeamInvite(
  token: string
): Promise<AcceptInviteResponseDTO> {
  return requestJson<AcceptInviteResponseDTO>(
    `/api/v1/team/invites/${encodeURIComponent(token)}/accept`,
    { method: "POST" }
  );
}

export async function updateTeamMemberRole(
  userId: string,
  role: TeamRole
): Promise<TeamMemberDTO> {
  return requestJson<TeamMemberDTO>(`/api/v1/team/members/${userId}`, {
    method: "PATCH",
    body: JSON.stringify({ role }),
  });
}

export async function removeTeamMember(userId: string): Promise<void> {
  await requestJson<void>(`/api/v1/team/members/${userId}`, {
    method: "DELETE",
  });
}


// --- Enterprise: Slack & Discord Incident Alerts ---

export type AlertProvider = "slack" | "discord";

export interface AlertChannelDTO {
  id: string;
  provider: AlertProvider | string;
  name: string;
  webhook_url_masked: string;
  events: string[];
  enabled: boolean;
  last_status?: string | null;
  last_error?: string | null;
  last_sent_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TestAlertResultDTO {
  ok: boolean;
  channel_id: string;
  provider: string;
  status: string;
  error?: string | null;
  supports_tools?: boolean | null;
}

export async function fetchAlertChannels(): Promise<AlertChannelDTO[]> {
  return requestJson<AlertChannelDTO[]>("/api/v1/alerts/channels");
}

export async function createAlertChannel(payload: {
  provider: AlertProvider;
  name: string;
  webhook_url: string;
  events: string[];
  enabled?: boolean;
}): Promise<AlertChannelDTO> {
  return requestJson<AlertChannelDTO>("/api/v1/alerts/channels", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateAlertChannel(
  channelId: string,
  payload: {
    name?: string;
    webhook_url?: string;
    events?: string[];
    enabled?: boolean;
  }
): Promise<AlertChannelDTO> {
  return requestJson<AlertChannelDTO>(`/api/v1/alerts/channels/${channelId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteAlertChannel(channelId: string): Promise<void> {
  await requestJson<void>(`/api/v1/alerts/channels/${channelId}`, {
    method: "DELETE",
  });
}

export async function testAlertChannel(channelId: string): Promise<TestAlertResultDTO> {
  return requestJson<TestAlertResultDTO>(`/api/v1/alerts/channels/${channelId}/test`, {
    method: "POST",
  });
}

// --- Enterprise: Scheduled Maintenance Runs ---

export type ScheduleAgent = "bump_deps" | "rebase" | "triage" | "review" | "fix";

export interface ScheduledRunDTO {
  id: string;
  repo_id: string;
  repo_full_name?: string | null;
  agent: ScheduleAgent | string;
  name: string;
  cron_expr: string;
  timezone: string;
  enabled: boolean;
  last_run_at?: string | null;
  next_run_at?: string | null;
  last_run_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TriggerScheduleResultDTO {
  schedule_id: string;
  run_id: string;
  status: string;
  next_run_at?: string | null;
}

export async function fetchSchedules(): Promise<ScheduledRunDTO[]> {
  return requestJson<ScheduledRunDTO[]>("/api/v1/schedules");
}

export async function createSchedule(payload: {
  repo_id: string;
  agent: ScheduleAgent;
  name: string;
  cron_expr: string;
  timezone: string;
  enabled?: boolean;
}): Promise<ScheduledRunDTO> {
  return requestJson<ScheduledRunDTO>("/api/v1/schedules", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateSchedule(
  scheduleId: string,
  payload: {
    repo_id?: string;
    agent?: ScheduleAgent;
    name?: string;
    cron_expr?: string;
    timezone?: string;
    enabled?: boolean;
  }
): Promise<ScheduledRunDTO> {
  return requestJson<ScheduledRunDTO>(`/api/v1/schedules/${scheduleId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteSchedule(scheduleId: string): Promise<void> {
  await requestJson<void>(`/api/v1/schedules/${scheduleId}`, {
    method: "DELETE",
  });
}

export async function triggerSchedule(scheduleId: string): Promise<TriggerScheduleResultDTO> {
  return requestJson<TriggerScheduleResultDTO>(`/api/v1/schedules/${scheduleId}/trigger`, {
    method: "POST",
  });
}

// --- Enterprise: Per-Tenant Custom Sandbox Runner ---

export type CustomSandboxDriver = "docker" | "ecs" | "e2b";

export interface SandboxRunnerConfigDTO {
  id?: string | null;
  driver: CustomSandboxDriver;
  config_json: Record<string, unknown>;
  has_secret: boolean;
  secret_keys: string[];
  enabled: boolean;
  last_validated_at?: string | null;
  last_validation_status?: string | null;
  last_validation_error?: string | null;
  updated_at?: string | null;
}

export interface SandboxRunnerTestResultDTO {
  ok: boolean;
  driver: CustomSandboxDriver;
  status: string;
  message: string;
  validated_at: string;
}

export async function fetchSandboxRunnerConfig(): Promise<SandboxRunnerConfigDTO> {
  return requestJson<SandboxRunnerConfigDTO>("/api/v1/settings/sandbox-runner");
}

export async function updateSandboxRunnerConfig(payload: {
  driver: CustomSandboxDriver;
  config_json: Record<string, unknown>;
  secrets?: Record<string, string>;
  enabled: boolean;
}): Promise<SandboxRunnerConfigDTO> {
  return requestJson<SandboxRunnerConfigDTO>("/api/v1/settings/sandbox-runner", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function testSandboxRunnerConfig(): Promise<SandboxRunnerTestResultDTO> {
  return requestJson<SandboxRunnerTestResultDTO>("/api/v1/settings/sandbox-runner/test", {
    method: "POST",
  });
}

// --- Enterprise: SAML SSO & SCIM v2 Provisioning ---

export interface SsoConfigDTO {
  id?: string | null;
  tenant_slug: string;
  provider_name: string;
  idp_entity_id: string;
  idp_sso_url: string;
  idp_x509_cert: string;
  domains: string[];
  enforce_sso: boolean;
  enabled: boolean;
  sp_entity_id: string;
  sp_metadata_url: string;
  acs_url: string;
  scim_base_url: string;
  updated_at?: string | null;
}

export interface ScimTokenDTO {
  id: string;
  name: string;
  token_prefix: string;
  last_used_at?: string | null;
  revoked_at?: string | null;
  created_at: string;
}

export interface CreatedScimTokenDTO extends ScimTokenDTO {
  token: string;
}

export async function fetchSsoConfig(): Promise<SsoConfigDTO> {
  return requestJson<SsoConfigDTO>("/api/v1/sso/config");
}

export async function updateSsoConfig(payload: {
  provider_name: string;
  idp_entity_id: string;
  idp_sso_url: string;
  idp_x509_cert: string;
  domains: string[];
  enforce_sso: boolean;
  enabled: boolean;
}): Promise<SsoConfigDTO> {
  return requestJson<SsoConfigDTO>("/api/v1/sso/config", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function fetchScimTokens(): Promise<ScimTokenDTO[]> {
  return requestJson<ScimTokenDTO[]>("/api/v1/sso/scim-tokens");
}

export async function createScimToken(name: string): Promise<CreatedScimTokenDTO> {
  return requestJson<CreatedScimTokenDTO>("/api/v1/sso/scim-tokens", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export async function revokeScimToken(tokenId: string): Promise<void> {
  await requestJson<void>(`/api/v1/sso/scim-tokens/${tokenId}`, {
    method: "DELETE",
  });
}

export async function startSamlSsoByEmail(email: string): Promise<{ redirect_url: string; tenant_slug: string }> {
  return requestJson<{ redirect_url: string; tenant_slug: string }>(
    `/api/v1/sso/start?email=${encodeURIComponent(email)}&response_mode=json`
  );
}

// --- Bulk-fix 2027-01-01 API Contract Extensions ---

export async function verifyEmail(token: string): Promise<{ status: string; email?: string }> {
  invalidateAuthCache();
  return requestJson<{ status: string; email?: string }>("/api/v1/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

export interface ProviderStatusDTO {
  provider: "openai" | "anthropic" | "openrouter";
  configured: boolean;
  last4?: string | null;
  key_hint?: string | null;
  status: "not_set" | "saved" | "verified" | "failed";
  verified_at?: string | null;
  last_error?: string | null;
}

export interface AgentEntitlementDTO {
  agent: string;
  allowed: boolean;
  required_plan?: string | null;
  feature_key?: string | null;
  reason?: string | null;
}

export type ActivationStatus =
  | "not_activated"
  | "activation_pr_open"
  | "active"
  | "not_merged"
  | "drifted"
  | "invalid_config"
  | "app_access_lost";

export interface StackDetectionDTO {
  repo_id: string;
  full_name: string;
  stack: "node-npm" | "node-pnpm" | "node-yarn" | "node-bun" | "python-uv" | "go" | "rust" | "custom";
  base_image: string;
  setup_commands: string[];
  verify_setup: string | null;
  verify_commands: string[];
  network_allowlist: string[];
  has_dependencies: boolean;
  has_lockfile: boolean;
  detected_files: string[];
  reasons: string[];
}

export async function deleteLlmProviderKey(
  provider: "openai" | "anthropic" | "openrouter",
): Promise<WorkspaceSettingsDTO> {
  return requestJson<WorkspaceSettingsDTO>(`/api/v1/settings/llm/${encodeURIComponent(provider)}`, {
    method: "DELETE",
  });
}

export async function detectRepoStack(repoId: string): Promise<StackDetectionDTO> {
  return requestJson<StackDetectionDTO>(`/api/v1/repos/${encodeURIComponent(repoId)}/detect-stack`, {
    method: "POST",
  });
}

export async function fetchRepoDetail(repoId: string): Promise<Repository> {
  return requestJson<Repository>(`/api/v1/repos/${encodeURIComponent(repoId)}`);
}

export async function checkRepoHealth(repoId: string): Promise<Repository> {
  return requestJson<Repository>(`/api/v1/repos/${encodeURIComponent(repoId)}/check-health`, {
    method: "POST",
  });
}

export async function recreateActivationPr(repoId: string): Promise<{ pr_url?: string; pr_number?: number; detail?: string }> {
  return requestJson<{ pr_url?: string; pr_number?: number; detail?: string }>(
    `/api/v1/repos/${encodeURIComponent(repoId)}/recreate-activation-pr`,
    { method: "POST" },
  );
}

export interface PlanBoardSummaryDTO {
  id: string;
  repo_id: string;
  repo_full_name: string;
  issue_number: number;
  issue_title: string;
  issue_url: string;
  plan_run_id: string | null;
  status: "pending_approval" | "approved" | "in_progress" | "done";
  auto_run_next: boolean;
  total_tasks: number;
  approved_tasks: number;
  done_tasks: number;
  in_progress_tasks: number;
  created_at: string;
}

export interface PlanTaskDetailDTO {
  id: string;
  board_id: string;
  repo_id: string;
  issue_number: number;
  key: string;
  title: string;
  description: string;
  file_scope: string[];
  depends_on: string[];
  status: "proposed" | "approved" | "in_progress" | "done" | "failed";
  ready_to_build: boolean;
  blocked_by: string[];
  latest_run_id: string | null;
  latest_run_status: string | null;
  pr_number: number | null;
  pr_url: string | null;
  pr_merged: boolean;
  can_mark_done: boolean;
}

export interface PlanBoardDetailDTO extends PlanBoardSummaryDTO {
  tasks: PlanTaskDetailDTO[];
}

export async function fetchPlanBoards(): Promise<PlanBoardSummaryDTO[]> {
  return requestJson<PlanBoardSummaryDTO[]>("/api/v1/plan-boards");
}

export async function fetchPlanBoard(boardId: string): Promise<PlanBoardDetailDTO> {
  return requestJson<PlanBoardDetailDTO>(`/api/v1/plan-boards/${encodeURIComponent(boardId)}`);
}

export async function updatePlanBoard(
  boardId: string,
  payload: { auto_run_next?: boolean },
): Promise<PlanBoardDetailDTO> {
  return requestJson<PlanBoardDetailDTO>(`/api/v1/plan-boards/${encodeURIComponent(boardId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function approveAllPlanTasks(boardId: string): Promise<PlanBoardDetailDTO> {
  return requestJson<PlanBoardDetailDTO>(`/api/v1/plan-boards/${encodeURIComponent(boardId)}/approve-all`, {
    method: "POST",
  });
}

export async function createBoardTask(
  boardId: string,
  payload: { key?: string; title: string; description?: string; file_scope?: string[]; depends_on?: string[] },
): Promise<PlanTaskDetailDTO> {
  return requestJson<PlanTaskDetailDTO>(`/api/v1/plan-boards/${encodeURIComponent(boardId)}/tasks`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateBoardTask(
  boardId: string,
  taskId: string,
  payload: { title?: string; description?: string; file_scope?: string[]; depends_on?: string[]; status?: string },
): Promise<PlanTaskDetailDTO> {
  return requestJson<PlanTaskDetailDTO>(
    `/api/v1/plan-boards/${encodeURIComponent(boardId)}/tasks/${encodeURIComponent(taskId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

export async function deleteBoardTask(boardId: string, taskId: string): Promise<void> {
  await requestJson<void>(
    `/api/v1/plan-boards/${encodeURIComponent(boardId)}/tasks/${encodeURIComponent(taskId)}`,
    { method: "DELETE" },
  );
}

export async function runBoardTaskBuild(boardId: string, taskId: string): Promise<{ id: string; status: string }> {
  return requestJson<{ id: string; status: string }>(
    `/api/v1/plan-boards/${encodeURIComponent(boardId)}/tasks/${encodeURIComponent(taskId)}/run-build`,
    { method: "POST" },
  );
}
