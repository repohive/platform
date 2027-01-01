"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Play, RefreshCw, ShieldAlert } from "lucide-react";
import { Button, Select } from "@repohive/ui-components";
import { Shell, StatusBadge } from "@/components/Shell";
import { fetchRepos, fetchRuns, fetchUsage, triggerManualRun } from "@/lib/api";
import { triggerHaptic } from "@/lib/mobile-bridge";
import {
  ALL_AGENTS,
  type AgentName,
  type AgentRun,
  type Repository,
  type UsageView,
} from "@/lib/demo-data";

const STATUSES = ["", "QUEUED", "RUNNING", "VERIFYING", "WRITING", "DONE", "FAILED", "CANCELED"];

type RunWithError = AgentRun & {
  trigger_type?: string | null;
  trigger_event?: string | null;
  cost_usd?: string | number | null;
  error_class?: string | null;
  error_message?: string | null;
  pr_url?: string | null;
};

export default function RunsPage() {
  const router = useRouter();
  const [runs, setRuns] = useState<RunWithError[]>([]);
  const [repos, setRepos] = useState<Repository[]>([]);
  const [usage, setUsage] = useState<UsageView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [agentFilter, setAgentFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [showTrigger, setShowTrigger] = useState(false);
  const [triggerRepo, setTriggerRepo] = useState("");
  const [triggerAgent, setTriggerAgent] = useState<AgentName>("triage");
  const [triggerRequest, setTriggerRequest] = useState("");
  const [triggerMsg, setTriggerMsg] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      const [runsRes, reposRes, usageRes] = await Promise.all([
        fetchRuns({
          status: statusFilter || undefined,
          agent: agentFilter || undefined,
        }),
        fetchRepos(),
        fetchUsage(),
      ]);
      setRuns(runsRes.data as RunWithError[]);
      setRepos(reposRes.data);
      setUsage(usageRes.data);
      setTriggerRepo((current) =>
        reposRes.data.some((repo) => repo.id === current) ? current : reposRes.data[0]?.id ?? ""
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load agent runs.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, agentFilter]);

  const repoMap = new Map(repos.map((r) => [r.id, r.full_name]));
  const activeCount = runs.filter((r) =>
    ["QUEUED", "RUNNING", "VERIFYING", "WRITING"].includes(r.status)
  ).length;
  const doneCount = runs.filter((r) => r.status === "DONE").length;
  const finishedCount = runs.filter((r) =>
    ["DONE", "FAILED", "CANCELED"].includes(r.status)
  ).length;
  const successRateLabel = finishedCount > 0 ? `${Math.round((doneCount / finishedCount) * 100)}%` : "—";

  async function handleTrigger(e: React.FormEvent) {
    e.preventDefault();
    if (!triggerRepo || !ALL_AGENTS.includes(triggerAgent)) return;
    setTriggerMsg(null);
    try {
      const created = await triggerManualRun({
        repo_id: triggerRepo,
        agent: triggerAgent,
        request: triggerRequest || "Manual dashboard trigger",
        require_approval: false,
      });
      setRuns((prev) => [created as RunWithError, ...prev]);
      setShowTrigger(false);
      setTriggerRequest("");
      triggerHaptic("success");
      setTriggerMsg(`Queued ${created.agent} run ${created.id.slice(0, 8)}`);
    } catch (err) {
      triggerHaptic("error");
      setTriggerMsg(`Could not trigger run: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return (
    <Shell>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl text-ink">Agent Runs</h1>
          <p className="text-sm text-muted mt-1">
            Inspect recent runs, failure reasons, token usage, and verification results.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            className="min-h-[44px]"
            type="button"
            onClick={() => void load()}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          {!loadError && (
            <Button
              variant="primary"
              className="min-h-[44px]"
              type="button"
              onClick={() => setShowTrigger((v) => !v)}
            >
              <Play className="h-4 w-4" />
              Trigger Run
            </Button>
          )}
        </div>
      </div>

      {/* Audit #3: When API is unreachable, show ONLY the error state — no fake 100% stats */}
      {loadError ? (
        <div
          role="alert"
          className="rounded-xl border border-accent/40 bg-accent/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-semibold text-sm text-ink">Unable to load runs</h2>
              <p className="text-sm text-muted mt-0.5">{loadError}</p>
            </div>
          </div>
          <Button
            variant="primary"
            className="min-h-[44px] shrink-0"
            type="button"
            onClick={() => void load()}
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </Button>
        </div>
      ) : (
        <>
          {triggerMsg && (
            <div role="status" className="rounded-lg border border-line bg-stone px-4 py-3 text-sm text-ink">
              {triggerMsg}
            </div>
          )}

          {showTrigger && (
            <form
              noValidate
              onSubmit={handleTrigger}
              className="rounded-xl border border-line bg-surface p-4 sm:p-5 grid grid-cols-1 md:grid-cols-4 gap-4"
            >
              <div>
                <label htmlFor="trigger-repo" className="block text-xs font-mono uppercase text-muted mb-1">
                  Repository
                </label>
                <Select
                  id="trigger-repo"
                  aria-label="Repository"
                  value={triggerRepo}
                  onValueChange={(v) => setTriggerRepo(typeof v === "string" ? v : "")}
                  options={repos.map((r) => ({ value: r.id, label: r.full_name }))}
                  placeholder="Select repository"
                />
              </div>
              <div>
                <label htmlFor="trigger-agent" className="block text-xs font-mono uppercase text-muted mb-1">
                  Agent
                </label>
                <Select
                  id="trigger-agent"
                  aria-label="Agent"
                  value={triggerAgent}
                  onValueChange={(v) => { if (typeof v === "string") setTriggerAgent(v as AgentName); }}
                  options={ALL_AGENTS.map((a) => ({ value: a, label: a }))}
                />
              </div>
              <div>
                <label htmlFor="trigger-request" className="block text-xs font-mono uppercase text-muted mb-1">
                  Instructions
                </label>
                <input
                  id="trigger-request"
                  type="text"
                  value={triggerRequest}
                  onChange={(e) => setTriggerRequest(e.target.value)}
                  placeholder="Optional prompt or issue reference..."
                  className="rh-input rh-width-full"
                />
              </div>
              <div className="flex items-end gap-2">
                <Button variant="primary" className="min-h-[44px] flex-1" type="submit" disabled={!triggerRepo}>
                  Queue Run
                </Button>
                <Button variant="ghost" className="min-h-[44px]" type="button" onClick={() => setShowTrigger(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-xl border border-line bg-surface p-4">
              <div className="text-xs font-mono uppercase text-muted">Active Runs</div>
              <div className="font-display text-2xl sm:text-3xl text-ink mt-1">{activeCount}</div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-4">
              <div className="text-xs font-mono uppercase text-muted">Run Success Rate</div>
              <div className="font-display text-2xl sm:text-3xl text-ink mt-1">{successRateLabel}</div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-4">
              <div className="text-xs font-mono uppercase text-muted">Completed</div>
              <div className="font-display text-2xl sm:text-3xl text-ink mt-1">{doneCount}</div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-4">
              <div className="text-xs font-mono uppercase text-muted">Monthly Spend</div>
              <div className="font-display text-2xl sm:text-3xl text-ink mt-1">
                ${Number(usage?.cost_usd ?? 0).toFixed(2)}
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-48">
              <label htmlFor="runs-status-filter" className="block text-xs font-mono uppercase text-muted mb-1">
                Status
              </label>
              <Select
                id="runs-status-filter"
                aria-label="Filter by status"
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(typeof v === "string" ? v : "")}
                options={STATUSES.map((s) => ({ value: s, label: s || "All statuses" }))}
              />
            </div>
            <div className="w-full sm:w-48">
              <label htmlFor="runs-agent-filter" className="block text-xs font-mono uppercase text-muted mb-1">
                Agent
              </label>
              <Select
                id="runs-agent-filter"
                aria-label="Filter by agent"
                value={agentFilter}
                onValueChange={(v) => setAgentFilter(typeof v === "string" ? v : "")}
                options={[
                  { value: "", label: "All agents" },
                  ...ALL_AGENTS.map((a) => ({ value: a, label: a })),
                ]}
              />
            </div>
          </div>

          {loading ? (
            <div className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
              Loading runs...
            </div>
          ) : runs.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface p-8 text-center space-y-1.5">
              <p className="text-sm font-medium text-ink">No matching runs</p>
              <p className="text-xs text-muted">
                Comment <code className="font-mono">/triage</code>, <code className="font-mono">/fix</code>, or <code className="font-mono">/plan</code> on an issue, or click Trigger Run above.
              </p>
            </div>
          ) : (
            <>
              {/* Phone: stacked cards (no horizontal scroll) */}
              <div className="md:hidden space-y-3">
                {runs.map((run) => {
                  const repoName = repoMap.get(run.repo_id) ?? run.repo_id.slice(0, 8);
                  return (
                    <Link
                      key={run.id}
                      href={`/dashboard/runs/${run.id}`}
                      className="block rounded-xl border border-line bg-surface p-4 space-y-2 hover:border-line-strong transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-accent">
                          {run.id.slice(0, 8)}
                        </span>
                        <StatusBadge status={run.status} />
                      </div>
                      <div className="text-sm font-medium text-ink break-all">{repoName}</div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-muted">
                        <span className="uppercase">{run.agent}</span>
                        <span>·</span>
                        <span>{run.trigger_type ?? run.trigger_event ?? "manual"}</span>
                        <span>·</span>
                        <span>${Number(run.cost_usd ?? 0).toFixed(4)}</span>
                      </div>
                      {run.status === "FAILED" && (run.error_message || run.error_class) && (
                        <p className="text-xs text-accent-deep bg-accent/10 border border-accent/30 rounded px-2.5 py-1.5 break-words">
                          {run.error_class ? `${run.error_class}: ` : ""}
                          {run.error_message || "Run failed"}
                        </p>
                      )}
                      <div className="text-[11px] text-muted">
                        {run.started_at ? new Date(run.started_at).toLocaleString() : "—"}
                      </div>
                    </Link>
                  );
                })}
              </div>

              {/* Desktop: clickable table rows */}
              <div className="hidden md:block rh-card rh-overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-stone text-xs font-mono uppercase text-muted border-b border-line">
                    <tr>
                      <th className="px-4 py-3">Run</th>
                      <th className="px-4 py-3">Repository</th>
                      <th className="px-4 py-3">Agent</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Cost</th>
                      <th className="px-4 py-3">Started</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone">
                    {runs.map((run) => {
                      const repoName = repoMap.get(run.repo_id) ?? run.repo_id.slice(0, 8);
                      return (
                        <tr
                          key={run.id}
                          onClick={() => router.push(`/dashboard/runs/${run.id}`)}
                          className="hover:bg-stone/50 cursor-pointer transition-colors"
                        >
                          <td className="px-4 py-3 font-mono text-xs">
                            <Link
                              href={`/dashboard/runs/${run.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-accent hover:underline py-1 inline-block"
                            >
                              {run.id.slice(0, 8)}
                            </Link>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-mono text-xs text-ink">{repoName}</div>
                            {run.status === "FAILED" && (run.error_message || run.error_class) && (
                              <div className="mt-1 flex items-center gap-1.5 text-xs text-accent-deep max-w-md truncate">
                                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">
                                  {run.error_class ? `${run.error_class}: ` : ""}
                                  {run.error_message}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs uppercase text-ink">{run.agent}</td>
                          <td className="px-4 py-3">
                            <StatusBadge status={run.status} />
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-muted">
                            ${Number(run.cost_usd ?? 0).toFixed(4)}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">
                            {run.started_at ? new Date(run.started_at).toLocaleString() : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </Shell>
  );
}
