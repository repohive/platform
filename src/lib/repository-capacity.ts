import {
  ApiError, authMe, fetchEntitlements, fetchRepos,
  type AuthResponseDTO, type EntitlementsResponseDTO, type Repository, type SetupStatusDTO,
} from "@/lib/api";
export { planDisplayName, repositoryHoldLabel, repositorySelectionGuidance } from "@/lib/repository-allowance";

export interface RepositoryCapacity {
  active: number;
  discovered: number;
  limit: number;
  remaining: number;
  plan: EntitlementsResponseDTO["plan"];
  cloud: boolean;
}

export interface WorkspaceViewer {
  key: string;
  tenantId: string;
  actorId: string;
  canManageRepositories: boolean;
}

export function workspaceViewer(session: AuthResponseDTO | null): WorkspaceViewer | null {
  if (!session?.tenant?.id || !session.user?.id || !session.role) return null;
  return {
    tenantId: session.tenant.id,
    actorId: session.user.id,
    canManageRepositories: !session.tenant.suspended && (session.role === "owner" || session.role === "admin"),
    key: JSON.stringify([session.tenant.id, session.user.id, session.role, session.tenant.mode, session.tenant.plan, Boolean(session.tenant.suspended)]),
  };
}

export function sameWorkspaceViewer(session: AuthResponseDTO | null, viewer: WorkspaceViewer): boolean {
  return workspaceViewer(session)?.key === viewer.key;
}

export async function requireWorkspaceViewer(viewer: WorkspaceViewer): Promise<AuthResponseDTO> {
  const auth = await authMe();
  if (!sameWorkspaceViewer(auth, viewer)) throw new Error("The workspace session changed. Reload before continuing.");
  return auth;
}

export interface RepositoryWorkspace {
  scope: string;
  status: SetupStatusDTO;
  repos: Repository[];
  capacity: RepositoryCapacity;
}

// /setup/status has no tenant ID. Use the onboarding DTO returned by the
// same /auth/me response as the verified actor/tenant, not a standalone status.
export async function readRepositoryWorkspace(viewer: WorkspaceViewer): Promise<RepositoryWorkspace> {
  await requireWorkspaceViewer(viewer);
  const [inventory, entitlement] = await Promise.all([fetchRepos(), fetchEntitlements()]);
  const auth = await requireWorkspaceViewer(viewer);
  const status = auth.onboarding;
  const capacity = status && repositoryCapacity(status, entitlement);
  if (!capacity || inventory.demo || !Array.isArray(inventory.data)
      || entitlement.tenant_id !== viewer.tenantId || entitlement.plan !== auth.tenant.plan
      || entitlement.self_hosted !== status.self_hosted || !Array.isArray(status.github_installations)
      || inventory.data.some(repo => repo.tenant_id !== viewer.tenantId || typeof repo.enabled !== "boolean")
      || new Set(inventory.data.map(repo => repo.id)).size !== inventory.data.length
      || inventory.data.length !== capacity.discovered
      || inventory.data.filter(repo => repo.enabled).length !== capacity.active
      || entitlement.usage?.repos_count !== capacity.active) {
    throw new Error("Could not confirm current repository status and allowance. Reload and try again.");
  }
  return { scope: viewer.key, status, repos: inventory.data, capacity };
}

export function repositoryCapacity(
  setup: SetupStatusDTO | null,
  entitlement: EntitlementsResponseDTO | null,
): RepositoryCapacity | null {
  if (!setup || !entitlement) return null;
  const active = setup.repos_activated;
  const discovered = setup.repos_total;
  const limit = entitlement.limits?.max_repos;
  if (!Number.isSafeInteger(active) || active < 0 ||
      !Number.isSafeInteger(discovered) || discovered < active ||
      typeof limit !== "number" || !Number.isSafeInteger(limit) || limit < 0 ||
      typeof entitlement.self_hosted !== "boolean") return null;
  return { active, discovered, limit, remaining: Math.max(0, limit - active),
    plan: entitlement.plan, cloud: !entitlement.self_hosted };
}

export function repositoryFact(snapshot: RepositoryWorkspace, repo: Repository): string {
  const install = snapshot.status.github_installations.find(item => item.id === repo.installation_id);
  return JSON.stringify([
    snapshot.scope, repo.tenant_id, repo.id, repo.github_id, repo.installation_id,
    repo.full_name, repo.default_branch, repo.enabled, repo.paused ?? false, repo.is_private,
    install ? [install.id, install.github_id, install.suspended_at ?? null] : null,
    snapshot.capacity.plan, snapshot.capacity.cloud, snapshot.capacity.limit, snapshot.capacity.active,
    snapshot.capacity.discovered,
  ]);
}

export type RepositoryActivationHold = "installation_unavailable" | "over_limit" | "limit_reached" | "private_plan";

export function repositoryActivationHold(snapshot: RepositoryWorkspace, repo: Repository): RepositoryActivationHold | null {
  const { capacity } = snapshot;
  if (!snapshot.status.github_installations.some(installation =>
    installation.id === repo.installation_id && !installation.suspended_at)) return "installation_unavailable";
  if (!capacity.cloud) return null;
  if (capacity.plan === "FREE" && repo.is_private) return "private_plan";
  if (capacity.active > capacity.limit) return "over_limit";
  if (!repo.enabled && capacity.active >= capacity.limit) return "limit_reached";
  return null;
}

export function repositoryManagementRequired(error: unknown): boolean {
  return hasRepositoryError(error, 403, "repo_manage_required")
    || (error instanceof ApiError && error.status === 403
      && error.detail === "Repository management requires a workspace owner or admin");
}

export function repositoryLimitConflict(error: unknown): boolean {
  return hasRepositoryError(error, 409, "repo_limit_reached");
}

export function privateRepositoryPlanRequired(error: unknown): boolean {
  return hasRepositoryError(error, 403, "private_repository_plan_required");
}

export function repositoryInstallationUnavailable(error: unknown): boolean {
  return hasRepositoryError(error, 409, "repo_installation_unavailable");
}

function hasRepositoryError(error: unknown, status: number, code: string): boolean {
  const detail = error instanceof ApiError ? error.detail : null;
  return error instanceof ApiError && error.status === status
    && detail !== null && typeof detail === "object"
    && "code" in detail && detail.code === code;
}
