"use client";

import { useEffect, useState } from "react";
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
    if (!triggerRepo && reposRes.data[0]) setTriggerRepo(reposRes.data[0].id);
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
          <p className="text-sm text-[#93a4be] mt-1">
            Monitor autonomous triage, fix, review, rebase, dependency bump, plan, and build workflows.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void load()}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm border border-[#243047] bg-[#111827] hover:bg-[#182234]"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={() => setShowTrigger((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium bg-sky-500 text-slate-950 hover:bg-sky-400"
          >
            <Play className="h-4 w-4" />
            Trigger Run
          </button>
        </div>
      </div>

      {triggerMsg && (
        <div className="mb-4 px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-sm text-sky-200">
          {triggerMsg}
        </div>
      )}

      {showTrigger && (
        <form
          onSubmit={handleTrigger}
          className="mb-6 p-5 rounded-xl border border-[#243047] bg-[#111827] grid grid-cols-1 md:grid-cols-4 gap-4 items-end"
        >
          <div>
            <label className="block text-xs text-[#93a4be] mb-1">Repository</label>
            <select
              value={triggerRepo}
              onChange={(e) => setTriggerRepo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0b0f17] border border-[#243047] text-sm"
            >
              {repos.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#93a4be] mb-1">Agent</label>
            <select
              value={triggerAgent}
              onChange={(e) => setTriggerAgent(e.target.value as AgentName)}
              className="w-full px-3 py-2 rounded-lg bg-[#0b0f17] border border-[#243047] text-sm"
            >
              {ALL_AGENTS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#93a4be] mb-1">Task / Prompt</label>
            <input
              value={triggerRequest}
              onChange={(e) => setTriggerRequest(e.target.value)}
              placeholder="e.g. Fix flaky webhook retry test"
              className="w-full px-3 py-2 rounded-lg bg-[#0b0f17] border border-[#243047] text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg text-sm font-medium bg-emerald-500 text-slate-950 hover:bg-emerald-400"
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
          label="Managed Tokens"
          value={usage ? (usage.tokens_in + usage.tokens_out).toLocaleString() : "—"}
          sub={usage ? `Est. $${usage.cost_usd} USD` : ""}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#111827] border border-[#243047] text-sm"
        >
          {STATUSES.map((s) => (
            <option key={s || "all"} value={s}>
              {s || "All Statuses"}
            </option>
          ))}
        </select>
        <select
          value={agentFilter}
          onChange={(e) => setAgentFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#111827] border border-[#243047] text-sm"
        >
          <option value="">All Agents</option>
          {ALL_AGENTS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-[#243047] bg-[#111827] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#182234] text-xs uppercase text-[#93a4be] border-b border-[#243047]">
              <tr>
                <th className="px-4 py-3">Run</th>
                <th className="px-4 py-3">Repository</th>
                <th className="px-4 py-3">Agent</th>
                <th className="px-4 py-3">Trigger</th>
                <th className="px-4 py-3">Base SHA</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#243047]">
              {runs.map((run) => (
                <tr key={run.id} className="hover:bg-[#182234]/60 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs">
                    <Link
                      href={`/dashboard/runs/${run.id}`}
                      className="text-sky-400 hover:underline font-medium"
                    >
                      {run.id.slice(0, 8)}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{repoMap.get(run.repo_id) ?? run.repo_id.slice(0, 8)}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded bg-[#182234] border border-[#243047] font-mono text-xs">
                      {run.agent}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#93a4be] max-w-xs truncate">{run.trigger}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[#93a4be]">
                    {run.base_sha.slice(0, 7)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={run.status} />
                      {run.status === "VERIFYING" && (
                        <span title="May require maintainer approval">
                          <ShieldAlert className="h-4 w-4 text-amber-400" />
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {runs.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#93a4be]">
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
    <div className="p-4 rounded-xl border border-[#243047] bg-[#111827]">
      <div className="text-xs text-[#93a4be] uppercase tracking-wider">{label}</div>
      <div className="text-2xl font-semibold mt-1">{value}</div>
      <div className="text-xs text-slate-400 mt-1">{sub}</div>
    </div>
  );
}
