"use client";

import { useEffect, useState } from "react";
import { OptionsSelect } from "@/components/OptionsSelect";
import Link from "next/link";
import { Play, RefreshCw, ShieldAlert } from "lucide-react";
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

const STATUSES = ["", "QUEUED", "RUNNING", "VERIFYING", "WRITING", "DONE", "FAILED"];

export default function OverviewPage() {
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [repos, setRepos] = useState<Repository[]>([]);
  const [usage, setUsage] = useState<UsageView | null>(null);
  const [demo, setDemo] = useState(false);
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
    const [runsRes, reposRes, usageRes] = await Promise.all([
      fetchRuns({
        status: statusFilter || undefined,
        agent: agentFilter || undefined,
      }),
      fetchRepos(),
      fetchUsage(),
    ]);
    setRuns(runsRes.data);
    setRepos(reposRes.data);
    setUsage(usageRes.data);
    setDemo(runsRes.demo || reposRes.demo || usageRes.demo);
    setTriggerRepo((current) =>
      reposRes.data.some((repo) => repo.id === current) ? current : reposRes.data[0]?.id ?? ""
    );
    setLoading(false);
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
  const passRate = finishedCount ? Math.round((doneCount / finishedCount) * 100) : 100;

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
      setRuns((prev) => [created, ...prev]);
      setShowTrigger(false);
      setTriggerRequest("");
      triggerHaptic("success");
      setTriggerMsg(`Queued ${created.agent} run ${created.id.slice(0, 8)}`);
    } catch (err) {
      triggerHaptic("error");
      setTriggerMsg(`Could not trigger against live API: ${String(err)}`);
    }
  }

  return (
    <Shell demo={demo}>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Agent Runs</h1>
          <p className="text-sm text-muted mt-1">
            Monitor autonomous triage, fix, review, rebase, dependency bump, plan, and build workflows.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void load()}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm border border-line bg-surface hover:bg-stone-hover"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={() => setShowTrigger((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium bg-accent text-white hover:bg-accent-hover"
          >
            <Play className="h-4 w-4" />
            Trigger Run
          </button>
        </div>
      </div>

      {triggerMsg && (
        <div className="mb-4 px-4 py-2.5 rounded-lg border border-ok/30 bg-ok/10 text-sm text-ok-hover">
          {triggerMsg}
        </div>
      )}

      {showTrigger && (
        <form
          onSubmit={handleTrigger}
          className="mb-6 p-5 rounded-xl border border-line bg-surface grid grid-cols-1 md:grid-cols-4 gap-4 items-end"
        >
          <div>
            <label htmlFor="trigger-repo" className="block text-xs text-muted mb-1">Repository</label>
            <OptionsSelect
              optionCount={repos.length}
              emptyLabel={loading ? "Loading repositories…" : "No repositories connected yet"}
              id="trigger-repo"
              value={triggerRepo}
              onChange={(e) => setTriggerRepo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-paper border border-line text-sm"
            >
              {repos.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.full_name}
                </option>
              ))}
            </OptionsSelect>
          </div>
          <div>
            <label htmlFor="trigger-agent" className="block text-xs text-muted mb-1">Agent</label>
            <OptionsSelect
              optionCount={ALL_AGENTS.length}
              emptyLabel="No agents available"
              id="trigger-agent"
              value={triggerAgent}
              onChange={(e) => setTriggerAgent(e.target.value as AgentName)}
              className="w-full px-3 py-2 rounded-lg bg-paper border border-line text-sm"
            >
              {ALL_AGENTS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </OptionsSelect>
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Task / Prompt</label>
            <input
              value={triggerRequest}
              onChange={(e) => setTriggerRequest(e.target.value)}
              placeholder="e.g. Fix flaky webhook retry test"
              className="w-full px-3 py-2 rounded-lg bg-paper border border-line text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={!triggerRepo || !ALL_AGENTS.includes(triggerAgent)}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-ok text-white hover:bg-ok-hover disabled:opacity-60"
          >
            Start Workflow
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard label="Active Runs" value={String(activeCount)} sub="In Temporal queue / sandbox" />
        <KpiCard label="Verify Pass Rate" value={`${passRate}%`} sub={`${doneCount} / ${finishedCount || 1} completed`} />
        <KpiCard
          label="Sandbox Minutes"
          value={usage ? Number(usage.sandbox_minutes).toFixed(1) : "—"}
          sub={usage?.limits ? `of ${usage.limits.sandbox_minutes} min/mo` : "Self-hosted unlimited"}
        />
        <KpiCard
          label="LLM Tokens"
          value={usage ? (usage.tokens_in + usage.tokens_out).toLocaleString() : "—"}
          sub={usage ? `Est. $${usage.cost_usd} USD` : ""}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <OptionsSelect
          optionCount={STATUSES.length}
          emptyLabel="No statuses available"
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-surface border border-line text-sm"
        >
          {STATUSES.map((s) => (
            <option key={s || "all"} value={s}>
              {s || "All Statuses"}
            </option>
          ))}
        </OptionsSelect>
        <OptionsSelect
          optionCount={ALL_AGENTS.length}
          emptyLabel="No agents available"
          aria-label="Filter by agent"
          value={agentFilter}
          onChange={(e) => setAgentFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-surface border border-line text-sm"
        >
          <option value="">All Agents</option>
          {ALL_AGENTS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </OptionsSelect>
      </div>

      <div className="rounded-xl border border-line bg-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-stone text-xs uppercase text-muted border-b border-line">
              <tr>
                <th className="px-4 py-3">Run</th>
                <th className="px-4 py-3">Repository</th>
                <th className="px-4 py-3">Agent</th>
                <th className="px-4 py-3">Trigger</th>
                <th className="px-4 py-3">Base SHA</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone">
              {runs.map((run) => (
                <tr key={run.id} className="hover:bg-surface transition-colors">
                  <td className="px-4 py-3 font-mono text-xs">
                    <Link
                      href={`/dashboard/runs/${run.id}`}
                      className="text-accent hover:underline font-medium"
                    >
                      {run.id.slice(0, 8)}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{repoMap.get(run.repo_id) ?? run.repo_id.slice(0, 8)}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded bg-stone border border-line font-mono text-xs">
                      {run.agent}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted max-w-xs truncate">{run.trigger}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted">
                    {run.base_sha.slice(0, 7)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={run.status} />
                      {run.status === "VERIFYING" && (
                        <span title="May require maintainer approval">
                          <ShieldAlert className="h-4 w-4 text-warn" />
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {runs.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    No runs match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Shell>
  );
}

function KpiCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="p-4 rounded-xl border border-line bg-surface">
      <div className="text-xs text-muted uppercase tracking-wider">{label}</div>
      <div className="text-2xl font-semibold mt-1">{value}</div>
      <div className="text-xs text-muted mt-1">{sub}</div>
    </div>
  );
}
