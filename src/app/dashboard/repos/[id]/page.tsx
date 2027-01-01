"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  GitPullRequest,
  History,
  Lock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { Button } from "@repohive/ui-components";
import { Shell } from "@/components/Shell";
import { useToastState } from "@/components/ToastScope";
import { useAgentEntitlement } from "@/components/FeatureGate";
import {
  checkRepoHealth,
  fetchPolicyHistory,
  fetchRepoDetail,
  fetchRepos,
  pauseRepository,
  recreateActivationPr,
  restorePolicySnapshot,
  resumeRepository,
  type ActivationStatus,
  type PolicySnapshotDTO,
  type Repository,
} from "@/lib/api";

type ExtendedRepo = Repository & {
  activation_status?: ActivationStatus;
  activation_checked_at?: string | null;
  activation_pr_url?: string | null;
  activation_error?: string | null;
  deployed_agents?: Record<string, boolean>;
  gated_agents_enabled?: string[];
  policy_summary?: Record<string, unknown> | null;
};

const ALL_AGENTS = ["triage", "review", "fix", "bump_deps", "rebase", "plan", "build"] as const;

const HEALTH_META: Record<ActivationStatus, { label: string; tone: string }> = {
  active: { label: "Active", tone: "bg-ok/10 text-ok border-ok/30" },
  activation_pr_open: { label: "Activation PR open", tone: "bg-warn/10 text-ink border-warn/40" },
  not_merged: { label: "PR not merged", tone: "bg-warn/10 text-ink border-warn/40" },
  drifted: { label: "Drifted", tone: "bg-accent/10 text-accent-deep border-accent/40" },
  invalid_config: { label: "Invalid config", tone: "bg-accent/10 text-accent-deep border-accent/40" },
  app_access_lost: { label: "App access lost", tone: "bg-accent/10 text-accent-deep border-accent/40" },
  not_activated: { label: "Not activated", tone: "bg-stone text-muted border-line" },
};

function AgentStatusRow({
  agent,
  deployed,
  gatedEnabled,
}: {
  agent: string;
  deployed: boolean | undefined;
  gatedEnabled: boolean;
}) {
  const ent = useAgentEntitlement(agent);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-paper px-3.5 py-2.5">
      <div className="flex items-center gap-2">
        <span className="font-mono text-xs font-semibold text-ink uppercase">{agent}</span>
        {!ent.allowed && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-stone border border-line font-mono text-[10px] text-muted">
            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
            {ent.requiredPlan}
          </span>
        )}
        {gatedEnabled && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-warn/15 border border-warn/40 text-[11px] text-ink">
            <AlertTriangle className="h-3 w-3 text-warn" aria-hidden="true" />
            Enabled in policy above current plan
          </span>
        )}
      </div>
      <div className="flex items-center gap-2 text-xs">
        {deployed === true ? (
          <span className="inline-flex items-center gap-1 font-mono text-ok">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Enabled
          </span>
        ) : deployed === false ? (
          <span className="font-mono text-muted">Disabled</span>
        ) : (
          <span className="font-mono text-muted">Not deployed</span>
        )}
        {!ent.allowed && (
          <Link href="/dashboard/billing" className="text-accent hover:underline font-medium">
            Upgrade
          </Link>
        )}
      </div>
    </div>
  );
}

export default function RepoDetailPage() {
  const params = useParams<{ id: string }>();
  const repoId = params?.id ?? "";
  const [repo, setRepo] = useState<ExtendedRepo | null>(null);
  const [history, setHistory] = useState<PolicySnapshotDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");

  const load = useCallback(async () => {
    if (!repoId) return;
    setLoading(true);
    try {
      let detail: ExtendedRepo | null = null;
      try {
        detail = (await fetchRepoDetail(repoId)) as ExtendedRepo;
      } catch {
        // Fallback to list if GET /repos/{id} isn't deployed yet
        const list = await fetchRepos();
        detail = (list.data.find((r) => r.id === repoId) as ExtendedRepo | undefined) ?? null;
      }
      setRepo(detail);
      if (detail) {
        const snaps = await fetchPolicyHistory(detail.id).catch(() => []);
        setHistory(snaps);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load repository details.");
    } finally {
      setLoading(false);
    }
  }, [repoId, setError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRecheck() {
    if (!repo) return;
    setBusy("check");
    try {
      const updated = (await checkRepoHealth(repo.id)) as ExtendedRepo;
      setRepo(updated);
      setNotice("Activation health check completed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Health check unavailable right now.");
    } finally {
      setBusy(null);
    }
  }

  async function handleRecreatePr() {
    if (!repo) return;
    setBusy("pr");
    try {
      const res = await recreateActivationPr(repo.id);
      setNotice(res.pr_url ? `Activation PR created: ${res.pr_url}` : "Activation PR re-created.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not re-create activation PR.");
    } finally {
      setBusy(null);
    }
  }

  async function handleTogglePause() {
    if (!repo) return;
    setBusy("pause");
    try {
      const updated = repo.paused
        ? await resumeRepository(repo.id)
        : await pauseRepository(repo.id, "Paused from repository detail page");
      setRepo((prev) => ({ ...(prev ?? {}), ...(updated as ExtendedRepo) }));
      setNotice(updated.paused ? "Bots paused for this repository." : "Bots resumed for this repository.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update repository pause state.");
    } finally {
      setBusy(null);
    }
  }

  async function handleRestore(snap: PolicySnapshotDTO) {
    if (!repo) return;
    setBusy(`snap-${snap.id}`);
    try {
      await restorePolicySnapshot(repo.id, snap.id);
      setNotice(`Restored policy snapshot v${snap.version}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore policy snapshot.");
    } finally {
      setBusy(null);
    }
  }

  const healthKey: ActivationStatus =
    repo?.activation_status ?? (repo?.enabled ? "active" : "not_activated");
  const healthMeta = HEALTH_META[healthKey] ?? HEALTH_META.not_activated;
  const needsPrAction =
    healthKey === "drifted" ||
    healthKey === "invalid_config" ||
    healthKey === "not_merged" ||
    healthKey === "not_activated";

  return (
    <Shell>
      <div className="mb-4">
        <Link
          href="/dashboard/repos"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm text-muted hover:text-ink transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Active Repos
        </Link>
      </div>

      {loading ? (
        <div className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
          Loading repository...
        </div>
      ) : !repo ? (
        <div className="rounded-xl border border-line bg-surface p-8 text-center space-y-3">
          <h1 className="font-display text-2xl text-ink">Repository not found</h1>
          <p className="text-sm text-muted">
            We couldn&apos;t find this repository in your workspace.
          </p>
          <Link href="/dashboard/repos" className="rh-button rh-button-primary min-h-[44px] inline-flex">
            Back to Repos
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Header & Health Card */}
          <div className="rounded-xl border border-line bg-surface p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2.5 rounded-lg bg-stone text-ink shrink-0">
                  <FolderGit2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h1 className="font-display text-2xl sm:text-3xl text-ink break-all">
                    {repo.full_name}
                  </h1>
                  <p className="font-mono text-xs text-muted mt-1">
                    Default branch: {repo.default_branch} · {repo.is_private ? "Private" : "Public"}
                    {repo.activation_checked_at
                      ? ` · Checked ${new Date(repo.activation_checked_at).toLocaleString()}`
                      : ""}
                  </p>
                </div>
              </div>
              <span className={`px-3 py-1 rounded-full border font-mono text-xs shrink-0 ${healthMeta.tone}`}>
                {healthMeta.label}
              </span>
            </div>

            {repo.activation_error && (
              <div role="alert" className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-ink flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-accent shrink-0 mt-0.5" aria-hidden="true" />
                <span>{repo.activation_error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
              <Button
                variant="secondary"
                className="min-h-[44px]"
                type="button"
                disabled={busy !== null}
                onClick={() => void handleRecheck()}
              >
                <RefreshCw className="h-4 w-4" />
                {busy === "check" ? "Checking..." : "Re-check health"}
              </Button>

              {needsPrAction && (
                <Button
                  variant="primary"
                  className="min-h-[44px]"
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleRecreatePr()}
                >
                  <GitPullRequest className="h-4 w-4" />
                  {busy === "pr" ? "Creating PR..." : "Re-create activation PR"}
                </Button>
              )}

              {repo.activation_pr_url && (
                <a
                  href={repo.activation_pr_url}
                  target="_blank"
                  rel="noreferrer"
                  className="rh-button rh-button-secondary min-h-[44px]"
                >
                  Open Activation PR
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}

              {repo.enabled && (
                <Button
                  variant={repo.paused ? "primary" : "secondary"}
                  className="min-h-[44px]"
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleTogglePause()}
                >
                  {repo.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                  {repo.paused ? "Resume Bots" : "Pause Bots"}
                </Button>
              )}

              <Link
                href={`/dashboard/setup?step=repos&repo=${encodeURIComponent(repo.id)}`}
                className="rh-button rh-button-ghost min-h-[44px]"
              >
                Configure in Setup Wizard
              </Link>
            </div>
          </div>

          {/* Deployed Agents State */}
          <section className="rounded-xl border border-line bg-surface p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl text-ink">Deployed Agents</h2>
              <p className="text-xs text-muted mt-0.5">
                Live state read from <code className="font-mono">.agents/policy.json</code> on{" "}
                <code className="font-mono">{repo.default_branch}</code>.
              </p>
            </div>
            {repo.gated_agents_enabled && repo.gated_agents_enabled.length > 0 && (
              <div role="alert" className="rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-xs text-ink flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-warn shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  This repository&apos;s policy enables{" "}
                  <strong className="font-mono">{repo.gated_agents_enabled.join(", ")}</strong>, which requires a higher plan. Re-create the activation PR or upgrade your plan to resolve.
                </span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ALL_AGENTS.map((ag) => (
                <AgentStatusRow
                  key={ag}
                  agent={ag}
                  deployed={repo.deployed_agents?.[ag]}
                  gatedEnabled={Boolean(repo.gated_agents_enabled?.includes(ag))}
                />
              ))}
            </div>
          </section>

          {/* Policy History */}
          <section className="rounded-xl border border-line bg-surface p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-muted" />
              <h2 className="font-display text-xl text-ink">Policy Snapshots</h2>
            </div>
            {history.length === 0 ? (
              <p className="text-sm text-muted">No policy snapshots recorded for this repository yet.</p>
            ) : (
              <div className="divide-y divide-stone border border-line rounded-lg">
                {history.map((snap) => (
                  <div key={snap.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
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
                      className="min-h-[44px]"
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleRestore(snap)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restore v{snap.version}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </Shell>
  );
}
