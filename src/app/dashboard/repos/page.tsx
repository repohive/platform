"use client";

import { useCallback, useEffect, useState } from "react";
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
  fetchPolicyHistory,
  fetchRepos,
  pauseRepository,
  restorePolicySnapshot,
  resumeRepository,
  type PolicySnapshotDTO,
  type Repository,
} from "@/lib/api";
import { useEntitlements } from "@/components/FeatureGate";

export default function ActiveReposPage() {
  const { entitlements, killSwitch, toggleKillSwitch } = useEntitlements();
  const [repos, setRepos] = useState<Repository[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyRepoId, setBusyRepoId] = useState<string | null>(null);
  const [selectedRepo, setSelectedRepo] = useState<Repository | null>(null);
  const [history, setHistory] = useState<PolicySnapshotDTO[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchRepos();
      setRepos(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load repositories");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function openHistory(repo: Repository) {
    setSelectedRepo(repo);
    setHistoryLoading(true);
    try {
      const rows = await fetchPolicyHistory(repo.id);
      setHistory(rows);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function handleTogglePause(repo: Repository) {
    setBusyRepoId(repo.id);
    setNotice(null);
    setError(null);
    try {
      const updated = repo.paused
        ? await resumeRepository(repo.id)
        : await pauseRepository(repo.id, "Paused via Active Repos Control Center");
      setRepos((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setNotice(
        updated.paused
          ? `Paused automation on ${updated.full_name}.`
          : `Resumed automation on ${updated.full_name}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update repo state");
    } finally {
      setBusyRepoId(null);
    }
  }

  async function handleRestoreSnapshot(repo: Repository, snapshot: PolicySnapshotDTO) {
    setNotice(null);
    setError(null);
    try {
      const restored = await restorePolicySnapshot(repo.id, snapshot.id);
      setHistory((prev) => [restored, ...prev]);
      setNotice(`Restored ${repo.full_name} to policy v${snapshot.version} (now v${restored.version}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restore failed");
    }
  }

  const canKillSwitch = entitlements?.features?.["ops.kill_switch"]?.allowed ?? false;
  const activeCount = repos.filter((r) => r.enabled && !r.paused).length;
  const pausedCount = repos.filter((r) => r.paused).length;
  const maxRepos = entitlements?.limits?.max_repos ?? 2;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-[#52514c]">
            Fleet Control Center
          </p>
          <h1 className="font-display text-3xl text-[#141413] mt-1">
            Active GitHub Repositories
          </h1>
          <p className="text-sm text-[#52514c] mt-1">
            Pause individual repositories, inspect webhook health, re-sync <code className="font-mono">.agents/</code> rules, or restore earlier policy versions.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            href="/dashboard/setup"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#181816] text-[#f7f5f0] text-xs font-medium hover:bg-[#2c2c28]"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Connect Repository
          </Link>
        </div>
      </div>

      {/* Top Operational KPIs + Kill Switch Card */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-4">
          <div className="font-mono text-[11px] uppercase text-[#52514c]">Active Repos</div>
          <div className="text-2xl font-semibold text-[#141413] mt-1">
            {activeCount}{" "}
            <span className="text-xs font-mono font-normal text-[#52514c]">
              / {maxRepos > 999 ? "∞" : maxRepos}
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-4">
          <div className="font-mono text-[11px] uppercase text-[#52514c]">Paused Repos</div>
          <div className="text-2xl font-semibold text-[#141413] mt-1">{pausedCount}</div>
        </div>
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-4">
          <div className="font-mono text-[11px] uppercase text-[#52514c]">Concurrency Cap</div>
          <div className="text-2xl font-semibold text-[#141413] mt-1">
            {entitlements?.limits?.concurrency ?? 1}{" "}
            <span className="text-xs font-mono font-normal text-[#52514c]">sandboxes</span>
          </div>
        </div>
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase text-[#52514c]">Global Kill Switch</span>
            <AlertOctagon
              className={`h-4 w-4 ${killSwitch?.active ? "text-[#c23e1b]" : "text-[#0f766e]"}`}
            />
          </div>
          {canKillSwitch ? (
            <button
              type="button"
              onClick={() =>
                toggleKillSwitch(
                  !killSwitch?.active,
                  !killSwitch?.active ? "Halted from Active Repos Control Center" : undefined
                )
              }
              className={`mt-2 w-full px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                killSwitch?.active
                  ? "bg-[#c23e1b] text-white hover:bg-[#a63315]"
                  : "bg-[#efece4] text-[#141413] border border-[#c6bfb0] hover:border-[#141413]"
              }`}
            >
              {killSwitch?.active ? "HALTED — Click to Resume" : "Engage Emergency Halt"}
            </button>
          ) : (
            <Link
              href="/dashboard/billing"
              className="mt-2 inline-flex items-center gap-1 text-xs font-mono text-[#c23e1b] hover:underline"
            >
              <Lock className="h-3 w-3" /> Unlock on TEAM plan
            </Link>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#0f766e]/30 bg-[#0f766e]/10 px-4 py-2.5 text-sm text-[#0f766e]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#c23e1b]/30 bg-[#c23e1b]/10 px-4 py-2.5 text-sm text-[#c23e1b]">
          {error}
        </div>
      )}

      {/* Repo Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {loading ? (
          <div className="rounded-xl border border-[#ddd8cc] bg-white p-6 text-sm text-[#52514c]">
            Loading repositories...
          </div>
        ) : repos.length === 0 ? (
          <div className="rounded-xl border border-[#ddd8cc] bg-white p-8 text-center lg:col-span-2">
            <p className="text-sm text-[#52514c]">No repositories connected yet.</p>
            <Link
              href="/dashboard/setup"
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#c23e1b] text-white text-xs font-medium"
            >
              Launch Guided Setup Wizard
            </Link>
          </div>
        ) : (
          repos.map((repo) => (
            <div
              key={repo.id}
              className="rounded-xl border border-[#ddd8cc] bg-white p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-lg bg-[#efece4] text-[#141413]">
                      <FolderGit2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-mono text-sm font-semibold text-[#141413] truncate">
                        {repo.full_name}
                      </h2>
                      <div className="text-xs text-[#52514c] font-mono">
                        branch: {repo.default_branch} · {repo.is_private ? "private" : "public"}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border font-mono text-[11px] ${
                      repo.paused
                        ? "bg-[#c23e1b]/10 text-[#c23e1b] border-[#c23e1b]/30"
                        : "bg-[#0f766e]/10 text-[#0f766e] border-[#0f766e]/30"
                    }`}
                  >
                    {repo.paused ? "PAUSED" : "ACTIVE"}
                  </span>
                </div>

                {repo.paused && repo.paused_reason && (
                  <p className="text-xs text-[#c23e1b] bg-[#c23e1b]/5 border border-[#c23e1b]/20 rounded px-3 py-1.5">
                    {repo.paused_reason}
                  </p>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {["triage", "review", "fix", "bump_deps", "rebase"].map((ag) => (
                    <span
                      key={ag}
                      className="px-2 py-0.5 rounded bg-[#f7f5f0] border border-[#ddd8cc] font-mono text-[11px] text-[#52514c]"
                    >
                      {ag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-[#efece4] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyRepoId === repo.id}
                    onClick={() => handleTogglePause(repo)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                      repo.paused
                        ? "bg-[#0f766e] text-white border-[#0f766e] hover:bg-[#0d635c]"
                        : "bg-white text-[#141413] border-[#c6bfb0] hover:border-[#141413]"
                    }`}
                  >
                    {repo.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    {busyRepoId === repo.id
                      ? "Updating..."
                      : repo.paused
                        ? "Resume Bots"
                        : "Pause Bots"}
                  </button>

                  <button
                    type="button"
                    onClick={() => openHistory(repo)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#c6bfb0] bg-white text-xs font-medium text-[#141413] hover:border-[#141413]"
                  >
                    <History className="h-3.5 w-3.5" />
                    Policy History
                  </button>
                </div>

                <Link
                  href="/dashboard/setup"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#52514c] hover:text-[#141413]"
                >
                  <RefreshCw className="h-3 w-3" />
                  Re-sync .agents/
                </Link>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Policy Version History Panel */}
      {selectedRepo && (
        <div className="rounded-xl border border-[#141413] bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-base text-[#141413]">
                Policy Version History · <span className="font-mono">{selectedRepo.full_name}</span>
              </h3>
              <p className="text-xs text-[#52514c]">
                Restore any prior <code className="font-mono">.agents/policy.json</code> snapshot in one click.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedRepo(null)}
              className="text-xs font-mono text-[#52514c] hover:text-[#141413]"
            >
              Close
            </button>
          </div>
          {historyLoading ? (
            <p className="text-xs text-[#52514c]">Loading policy snapshots...</p>
          ) : history.length === 0 ? (
            <p className="text-xs text-[#52514c]">No snapshots recorded for this repository yet.</p>
          ) : (
            <div className="divide-y divide-[#efece4] border border-[#ddd8cc] rounded-lg">
              {history.map((snap) => (
                <div
                  key={snap.id}
                  className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#181816] text-[#f7f5f0] font-mono text-[11px]">
                        v{snap.version}
                      </span>
                      <span className="text-sm font-medium text-[#141413]">
                        {snap.note || "Policy snapshot"}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-[#52514c] mt-1">
                      by {snap.created_by_email} · {new Date(snap.created_at).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestoreSnapshot(selectedRepo, snap)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#141413] text-xs font-medium hover:bg-[#141413] hover:text-[#f7f5f0]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore v{snap.version}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
