"use client";
import { useToastState } from "@/components/ToastScope";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  FolderGit2,
  History,
  Lock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Wand2,
} from "lucide-react";
import {
  checkRepoHealth,
  deactivateRepository,
  syncGithubInstallations,
  type ActivationStatus,
  fetchPolicyHistory,
  notifySetupUpdated,
  pauseRepository,
  restorePolicySnapshot,
  resumeRepository,
  type PolicySnapshotDTO,
  type Repository,
} from "@/lib/api";
import { useEntitlements } from "@/components/FeatureGate";
import { RepositoryCapacityState } from "@/components/RepositoryCapacityState";
import {
  readRepositoryWorkspace, repositoryActivationHold, repositoryFact, repositoryHoldLabel, repositoryManagementRequired,
  repositorySelectionGuidance, requireWorkspaceViewer, workspaceViewer,
  type RepositoryWorkspace, type WorkspaceViewer,
} from "@/lib/repository-capacity";
import { useAuth } from "@/lib/auth";
import { subscribeWorkspaceResume } from "@/lib/workspace-resume";
import { Button } from "@repohive/ui-components";

export default function ActiveReposPage() {
  const { session } = useAuth();
  const viewer = workspaceViewer(session);
  if (!viewer) return <p role="status">Waiting for a workspace session…</p>;
  return <WorkspaceRepositories key={viewer.key} initialViewer={viewer} />;
}

function WorkspaceRepositories({ initialViewer }: { initialViewer: WorkspaceViewer }) {
  const [viewer] = useState(initialViewer);
  const { entitlements: unscopedEntitlements, killSwitch: unscopedKillSwitch, toggleKillSwitch } = useEntitlements();
  const entitlements = unscopedEntitlements?.tenant_id === viewer.tenantId ? unscopedEntitlements : null;
  const killSwitch = entitlements ? unscopedKillSwitch : null;
  const [snapshot, setSnapshot] = useState<RepositoryWorkspace | null>(null);
  const repos = snapshot?.repos ?? [];
  const capacity = snapshot?.capacity ?? null;
  const [loading, setLoading] = useState(true);
  const [busyRepoId, setBusyRepoId] = useState<string | null>(null);
  const [inventoryUnavailable, setInventoryUnavailable] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState<{
    repoId: string; scope: string; generation: number; fact: string;
  } | null>(null);
  const mutating = useRef(false);
  const readVersion = useRef(0);
  const historyVersion = useRef(0);
  const alive = useRef(false);
  useLayoutEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const [selectedRepo, setSelectedRepo] = useState<Repository | null>(null);
  const [history, setHistory] = useState<PolicySnapshotDTO[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");

  const load = useCallback(async () => {
    const generation = ++readVersion.current;
    setConfirmDeactivate(null);
    historyVersion.current += 1;
    setSelectedRepo(null);
    setHistory([]);
    setHistoryLoading(false);
    setSnapshot(null);
    setLoading(true);
    const next = await readRepositoryWorkspace(viewer).catch(() => null);
    if (!alive.current || generation !== readVersion.current) return;
    setSnapshot(next);
    setInventoryUnavailable(!next);
    setLoading(false);
  }, [viewer]);

  useEffect(() => {
    const recheck = () => { void load(); };
    recheck();
    const resume = subscribeWorkspaceResume(() => { void load(); });
    const onStorage = () => { resume.markRefreshed(); void load(); };
    window.addEventListener("storage", onStorage);
    return () => {
      readVersion.current += 1;
      resume.unsubscribe();
      window.removeEventListener("storage", onStorage);
    };
  }, [load]);

  async function openHistory(repo: Repository) {
    if (repo.tenant_id !== viewer.tenantId) return;
    const generation = readVersion.current;
    const historyEpoch = ++historyVersion.current;
    const current = () => alive.current && generation === readVersion.current && historyEpoch === historyVersion.current;
    setSelectedRepo(repo);
    setHistoryLoading(true);
    try {
      await requireWorkspaceViewer(viewer);
      if (!current()) return;
      const rows = await fetchPolicyHistory(repo.id);
      if (current()) setHistory(rows.every(row => row.tenant_id === viewer.tenantId && row.repo_id === repo.id) ? rows : []);
    } catch {
      if (current()) setHistory([]);
    } finally {
      if (current()) setHistoryLoading(false);
    }
  }

  async function handleTogglePause(repo: Repository) {
    if (!viewer.canManageRepositories || !repo.enabled || !snapshot || mutating.current || confirmDeactivate || repo.tenant_id !== viewer.tenantId) return;
    const generation = readVersion.current;
    const current = () => alive.current && generation === readVersion.current;
    mutating.current = true;
    setBusyRepoId(repo.id);
    setNotice(null);
    setError(null);
    try {
      const verified = await readRepositoryWorkspace(viewer);
      if (!current()) return;
      const fresh = verified.repos.find(item => item.id === repo.id);
      if (!fresh || repositoryFact(verified, fresh) !== repositoryFact(snapshot, repo)) {
        throw new Error("Repository status changed. Review it before trying again.");
      }
      const updated = fresh.paused
        ? await resumeRepository(fresh.id)
        : await pauseRepository(fresh.id, "Paused via Active Repos Control Center");
      if (!current()) return;
      await requireWorkspaceViewer(viewer);
      if (!current()) return;
      if (updated.id !== fresh.id || updated.tenant_id !== viewer.tenantId
          || updated.installation_id !== fresh.installation_id || updated.enabled !== true
          || updated.paused !== !fresh.paused) {
        throw new Error("The server did not confirm the repository change.");
      }
      setNotice(updated.paused
        ? `Paused automation on ${updated.full_name}. It still uses a slot.`
        : `Resumed automation on ${updated.full_name}.`);
    } catch (err) {
      if (current()) setError(repositoryManagementRequired(err) ? "Ask a workspace owner or admin to pause or resume repositories." : err instanceof Error ? err.message : "Failed to update repository state.");
    } finally {
      if (current()) await load();
      if (alive.current) setBusyRepoId(null);
      mutating.current = false;
    }
  }

  function proposeDeactivation(repo: Repository) {
    if (!viewer.canManageRepositories || !snapshot || !repo.enabled || repo.tenant_id !== viewer.tenantId || mutating.current) return;
    setConfirmDeactivate({ repoId: repo.id, scope: viewer.key, generation: readVersion.current,
      fact: repositoryFact(snapshot, repo) });
  }

  async function handleDeactivate(repo: Repository) {
    const bound = confirmDeactivate;
    if (!viewer.canManageRepositories || !bound || bound.scope !== viewer.key || !repo.enabled || bound.repoId !== repo.id
        || mutating.current || !snapshot || inventoryUnavailable) return;
    const current = () => alive.current && bound.generation === readVersion.current;
    if (!current()) return;
    mutating.current = true;
    setConfirmDeactivate(null);
    setBusyRepoId(repo.id);
    setNotice(null);
    setError(null);
    try {
      const verified = await readRepositoryWorkspace(viewer);
      if (!current()) return;
      const fresh = verified.repos.find(item => item.id === bound.repoId);
      if (!fresh || !fresh.enabled || repositoryFact(verified, fresh) !== bound.fact) {
        throw new Error("Repository status changed. Review it before confirming deactivation again.");
      }
      const updated = await deactivateRepository(fresh.id);
      if (!current()) return;
      await requireWorkspaceViewer(viewer);
      if (!current()) return;
      if (updated.id !== fresh.id || updated.tenant_id !== viewer.tenantId
          || updated.installation_id !== fresh.installation_id || updated.enabled !== false) {
        throw new Error("The server did not confirm deactivation.");
      }
      setNotice(`Deactivation recorded for ${fresh.full_name}. This does not uninstall the GitHub App or remove history.`);
      notifySetupUpdated();
    } catch (err) {
      if (current()) setError(repositoryManagementRequired(err) ? "Ask a workspace owner or admin to deactivate repositories." : err instanceof Error
        ? err.message + " Check repository status before trying again."
        : "Could not confirm deactivation. Check repository status before trying again.");
    } finally {
      if (current()) await load();
      if (alive.current) setBusyRepoId(null);
      mutating.current = false;
    }
  }

  async function handleRestoreSnapshot(repo: Repository, selected: PolicySnapshotDTO) {
    if (repo.tenant_id !== viewer.tenantId || selected.tenant_id !== viewer.tenantId || selected.repo_id !== repo.id) return;
    const generation = readVersion.current;
    const historyEpoch = historyVersion.current;
    const current = () => alive.current && generation === readVersion.current && historyEpoch === historyVersion.current;
    setNotice(null);
    setError(null);
    try {
      await requireWorkspaceViewer(viewer);
      if (!current()) return;
      const restored = await restorePolicySnapshot(repo.id, selected.id);
      if (!current()) return;
      await requireWorkspaceViewer(viewer);
      if (!current() || restored.tenant_id !== viewer.tenantId || restored.repo_id !== repo.id) return;
      setHistory((prev) => [restored, ...prev]);
      setNotice(`Restored ${repo.full_name} to policy v${selected.version} (now v${restored.version}).`);
    } catch (err) {
      if (current()) setError(err instanceof Error ? err.message : "Restore failed.");
    }
  }

  const canKillSwitch = entitlements?.features?.["ops.kill_switch"]?.allowed ?? false;
  const pausedCount = repos.filter((r) => r.enabled && r.paused).length;
  const liveInstallations = new Set(snapshot?.status.github_installations.filter(row => !row.suspended_at).map(row => row.id));

  return (
    <div className="space-y-6">
      <div className="rh-display-flex-row rh-flex-wrap rh-items-end rh-justify-between rh-gap-16">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-muted">
            Fleet Control Center
          </p>
          <h1 className="font-display text-3xl text-ink mt-1">
            GitHub Repositories
          </h1>
          <p className="text-sm text-muted mt-1">
            Choose which connected repositories run bots, pause them, or restore earlier policy versions.
          </p>
        </div>
        {viewer.canManageRepositories && <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            className="min-h-[44px]"
            type="button"
            disabled={busyRepoId === "sync"}
            onClick={async () => {
              setBusyRepoId("sync");
              try {
                await syncGithubInstallations();
                setNotice("Synced GitHub installations and repositories.");
                await load();
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not sync repositories.");
              } finally {
                setBusyRepoId(null);
              }
            }}
          >
            <RefreshCw className="h-4 w-4" />
            {busyRepoId === "sync" ? "Syncing..." : "Re-sync repositories"}
          </Button>
          <Link
            href="/dashboard/setup?step=repos"
            className="rh-button rh-button-primary rh-button-sm rh-gap-6 min-h-[44px]"
          >
            <Wand2 className="h-4 w-4" />
            Connect Repository
          </Link>
        </div>}
      </div>

      {/* Top Operational KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rh-card rh-card-padding-md">
          <div className="font-mono text-[11px] uppercase text-muted mb-2">Repository Allowance</div>
          <RepositoryCapacityState capacity={capacity} loading={loading} showManageLink={false} onRefresh={() => void load()} />
          {capacity && !loading && (
            <p data-testid="repos-allowance-guidance" className="mt-2 text-xs text-ink">
              {repositorySelectionGuidance(capacity, snapshot?.status.github_installations.filter(row => !row.suspended_at).map(row => row.account_login))}
            </p>
          )}
        </div>
        <div className="rh-card rh-card-padding-md">
          <div className="font-mono text-[11px] uppercase text-muted">Paused Repos</div>
          <div className="text-2xl font-semibold text-ink mt-1">{loading || inventoryUnavailable ? "—" : pausedCount}</div>
        </div>
        <div className="rh-card rh-card-padding-md">
          <div className="font-mono text-[11px] uppercase text-muted">Concurrency Cap</div>
          <div className="text-2xl font-semibold text-ink mt-1">
            {entitlements?.limits?.concurrency ?? "—"}{" "}
            <span className="text-xs font-mono font-normal text-muted">sandboxes</span>
          </div>
        </div>

      </div>

      {/* Repo Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {loading ? (
          <div className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
            Loading repositories...
          </div>
        ) : inventoryUnavailable ? (
          <div role="alert" className="rounded-xl border border-line bg-surface p-8 text-sm text-muted lg:col-span-2">
            Could not load your repositories.{" "}
            <Button variant="link" type="button" onClick={() => void load()}>Retry</Button>
          </div>
        ) : repos.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-8 text-center lg:col-span-2">
            <p className="text-sm text-muted">No repositories connected yet.</p>
            <Link
              href="/dashboard/setup"
              className="rh-button rh-button-primary rh-button-sm rh-gap-6 mt-3"
            >
              Launch Guided Setup Wizard
            </Link>
          </div>
        ) : (
          repos.map((repo) => (
            <div
              key={repo.id}
              className="rounded-xl border border-line bg-surface p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="rh-display-flex-row rh-items-start rh-justify-between rh-gap-12">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-lg bg-stone text-ink">
                      <FolderGit2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-mono text-sm font-semibold text-ink break-all">
                        <Link href={`/dashboard/repos/${repo.id}`} className="hover:text-accent hover:underline">
                          {repo.full_name}
                        </Link>
                      </h2>
                      <div className="text-xs text-muted font-mono">
                        branch: {repo.default_branch} · {repo.is_private ? "private" : "public"}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border font-mono text-[11px] ${
                      !repo.enabled ? "bg-stone text-muted border-line" :
                        repo.paused || !liveInstallations.has(repo.installation_id)
                          ? "bg-accent/10 text-accent border-accent/30" : "bg-ok/10 text-ok border-ok/30"
                    }`}
                  >
                    {!repo.enabled ? "NOT ACTIVATED" : !liveInstallations.has(repo.installation_id)
                      ? "GITHUB ACCESS UNAVAILABLE" : repo.paused ? "PAUSED" : "ACTIVATED"}
                  </span>
                </div>

                {!repo.enabled && snapshot && (() => {
                  const hold = repositoryActivationHold(snapshot, repo);
                  const label = repositoryHoldLabel(hold);
                  if (!label) return null;
                  return (
                    <p role="status" className="text-xs text-accent-deep bg-accent/5 border border-accent/20 rounded px-3 py-1.5">
                      {hold === "private_plan"
                        ? `${label}. Your ${snapshot.capacity.plan === "FREE" ? "Free" : snapshot.capacity.plan} plan can activate public repositories only.`
                        : hold === "limit_reached"
                          ? `${label}. Deactivate another repository or upgrade to activate this one.`
                          : hold === "over_limit"
                            ? `${label}. Deactivate repositories until the workspace is within its allowance.`
                            : `${label}. Ask an owner or admin to check the GitHub installation.`}
                      {hold === "private_plan" && <>
                        {" "}
                        <Link href="/dashboard/billing" className="underline">View plans</Link>
                      </>}
                    </p>
                  );
                })()}

                {repo.enabled && repo.paused && repo.paused_reason && (
                  <p className="text-xs text-accent bg-accent/5 border border-accent/20 rounded px-3 py-1.5">
                    {repo.paused_reason}
                  </p>
                )}

                {repo.enabled && (() => {
                  const ext = repo as Repository & {
                    deployed_agents?: Record<string, boolean>;
                    activation_status?: ActivationStatus;
                    gated_agents_enabled?: string[];
                  };
                  const agents = ext.deployed_agents
                    ? Object.entries(ext.deployed_agents)
                    : [["triage", true], ["review", true], ["fix", true], ["bump_deps", true], ["rebase", true]] as [string, boolean][];
                  return (
                    <div className="space-y-2">
                      {ext.activation_status && ext.activation_status !== "active" && (
                        <p className="text-xs text-accent-deep bg-accent/10 border border-accent/30 rounded px-2.5 py-1.5 font-mono">
                          Health: {ext.activation_status.replaceAll("_", " ")}
                        </p>
                      )}
                      {ext.gated_agents_enabled && ext.gated_agents_enabled.length > 0 && (
                        <p className="text-xs text-ink bg-warn/10 border border-warn/40 rounded px-2.5 py-1.5">
                          Plan mismatch: <span className="font-mono">{ext.gated_agents_enabled.join(", ")}</span> enabled in policy above current plan.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        {agents.map(([ag, on]) => (
                          <span
                            key={ag}
                            className={`px-2 py-0.5 rounded border font-mono text-[11px] ${
                              on
                                ? "bg-ok/10 border-ok/30 text-ok"
                                : "bg-paper border-line text-muted line-through opacity-70"
                            }`}
                          >
                            {ag}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="pt-3 border-t border-stone flex flex-wrap items-center justify-between gap-2">
                <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-gap-8">
                  {viewer.canManageRepositories && repo.enabled && <Button
                    variant={repo.paused ? "primary" : "default"}
                    size="sm"
                    type="button"
                    disabled={busyRepoId !== null || confirmDeactivate !== null}
                    onClick={() => handleTogglePause(repo)}
                  >
                    {repo.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    {busyRepoId === repo.id
                      ? "Updating..."
                      : repo.paused
                        ? "Resume Bots"
                        : "Pause Bots"}
                  </Button>}

                  <Link
                    href={`/dashboard/repos/${repo.id}`}
                    className="rh-button rh-button-secondary rh-button-sm min-h-[44px]"
                  >
                    Details &amp; Health
                  </Link>
                  <Button
                    size="sm"
                    className="min-h-[44px]"
                    type="button"
                    onClick={() => openHistory(repo)}
                  >
                    <History className="h-3.5 w-3.5" />
                    Policy History
                  </Button>
                  {viewer.canManageRepositories && repo.enabled && <Button
                    variant="link"
                    size="sm" type="button" disabled={busyRepoId !== null || confirmDeactivate !== null}
                    onClick={() => proposeDeactivation(repo)}
                  >
                    Deactivate
                  </Button>}
                </div>

                {viewer.canManageRepositories && <Link
                  href={`/dashboard/setup?step=repos&repo=${encodeURIComponent(repo.id)}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-ink"
                >
                  <RefreshCw className="h-3 w-3" />
                  {repo.enabled ? "Re-sync .agents/" : snapshot && repositoryActivationHold(snapshot, repo) === "private_plan"
                    ? "Review in Guided Setup" : "Activate in Guided Setup"}
                </Link>}
              </div>
              {confirmDeactivate?.repoId === repo.id && (
                <section className="space-y-2 rounded-md border border-accent/30 bg-accent/5 p-3"
                  aria-label={`Confirm deactivation of ${repo.full_name}`}>
                  <p className="text-sm text-ink">Deactivate {repo.full_name}? This stops new bot runs for this repository without uninstalling the GitHub App or removing history.</p>
                  <div className="rh-display-flex-row rh-flex-wrap rh-gap-12">
                    <Button
                      variant="link" type="button" disabled={busyRepoId !== null} onClick={() => void handleDeactivate(repo)}
                    >
                      {busyRepoId === repo.id ? "Deactivating…" : "Confirm deactivation"}
                    </Button>
                    <Button
                      variant="link" type="button" disabled={busyRepoId !== null} onClick={() => setConfirmDeactivate(null)}
                    >Cancel</Button>
                  </div>
                </section>
              )}
            </div>
          ))
        )}
      </div>

      {/* Policy Version History Panel */}
      {selectedRepo && (
        <div className="rounded-xl border border-ink bg-surface p-5 space-y-4">
          <div className="rh-display-flex-row rh-items-center rh-justify-between">
            <div>
              <h3 className="font-semibold text-base text-ink">
                Policy Version History · <span className="font-mono">{selectedRepo.full_name}</span>
              </h3>
              <p className="text-xs text-muted">
                Restore any prior <code className="font-mono">.agents/policy.json</code> snapshot in one click.
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="font-mono"
              type="button"
              onClick={() => { historyVersion.current += 1; setSelectedRepo(null); }}
            >
              Close
            </Button>
          </div>
          {historyLoading ? (
            <p className="text-xs text-muted">Loading policy snapshots...</p>
          ) : history.length === 0 ? (
            <p className="text-xs text-muted">No snapshots recorded for this repository yet.</p>
          ) : (
            <div className="divide-y divide-stone border border-line rounded-lg">
              {history.map((snap) => (
                <div
                  key={snap.id}
                  className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="rh-display-flex-row rh-items-center rh-gap-8">
                      <span className="px-2 py-0.5 rounded bg-contrast text-contrast-fg font-mono text-[11px]">
                        v{snap.version}
                      </span>
                      <span className="text-sm font-medium text-ink">
                        {snap.note || "Policy snapshot"}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-muted mt-1">
                      by {snap.created_by_email} · {new Date(snap.created_at).toLocaleString()}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    type="button"
                    onClick={() => handleRestoreSnapshot(selectedRepo, snap)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore v{snap.version}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
