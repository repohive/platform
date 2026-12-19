"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  GitBranch,
  GitMerge,
  GitPullRequest,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import {
  executeRollback,
  fetchRollbacks,
  type WriteActionReceiptDTO,
} from "@/lib/api";
import { FeatureGate } from "@/components/FeatureGate";

export default function RollbacksPage() {
  const [receipts, setReceipts] = useState<WriteActionReceiptDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmReceipt, setConfirmReceipt] = useState<WriteActionReceiptDTO | null>(null);
  const [reason, setReason] = useState("Operator-initiated 1-click rollback");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setReceipts(await fetchRollbacks());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load write receipts");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleConfirmRollback() {
    if (!confirmReceipt) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await executeRollback(confirmReceipt.id, { reason });
      setReceipts((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setNotice(
        `Rolled back ${updated.repo_full_name} PR #${updated.pr_number ?? "—"} cleanly.`
      );
      setConfirmReceipt(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rollback failed");
    } finally {
      setBusy(false);
    }
  }

  const activeCount = receipts.filter((r) => r.status === "active").length;
  const rolledBackCount = receipts.filter((r) => r.status === "rolled_back").length;

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-[#52514c]">
          Safety & Recovery
        </p>
        <h1 className="font-display text-3xl text-[#141413] mt-1">
          Rollback & Write-Gate Receipts
        </h1>
        <p className="text-sm text-[#52514c] mt-1">
          Every external GitHub write through <code className="font-mono">GitHubWriteGate</code> records an immutable receipt with exact base, head, and merge SHAs for instant 1-click rollback.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-4">
          <div className="font-mono text-[11px] uppercase text-[#52514c]">Recorded Receipts</div>
          <div className="text-2xl font-semibold text-[#141413] mt-1">{receipts.length}</div>
        </div>
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-4">
          <div className="font-mono text-[11px] uppercase text-[#52514c]">Rollback-Ready</div>
          <div className="text-2xl font-semibold text-[#0f766e] mt-1">{activeCount}</div>
        </div>
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-4">
          <div className="font-mono text-[11px] uppercase text-[#52514c]">Rolled Back</div>
          <div className="text-2xl font-semibold text-[#c23e1b] mt-1">{rolledBackCount}</div>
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

      <FeatureGate
        feature="ops.rollback_pr"
        title="1-Click PR Rollback & Automated Revert"
        description="Close open agent PRs and delete branches, open automated git revert PRs for merged agent changes, or restore prior .agents/policy.json snapshots in a single click."
      >
        <div className="rounded-xl border border-[#ddd8cc] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#efece4] text-xs font-mono uppercase text-[#52514c] border-b border-[#ddd8cc]">
                <tr>
                  <th className="px-4 py-3">Action & Repository</th>
                  <th className="px-4 py-3">Branch & SHAs</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">1-Click Recovery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece4]">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-[#52514c]">
                      Loading receipts...
                    </td>
                  </tr>
                ) : receipts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-[#52514c]">
                      No write-gate receipts recorded yet.
                    </td>
                  </tr>
                ) : (
                  receipts.map((r) => {
                    const actionLabel =
                      r.action_type === "pr_merged"
                        ? "Revert Merged PR"
                        : r.action_type === "policy_updated"
                          ? "Restore Policy"
                          : "Close PR & Delete Branch";
                    return (
                      <tr key={r.id} className="hover:bg-[#faf8f4]">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            {r.action_type === "pr_merged" ? (
                              <GitMerge className="h-4 w-4 text-[#0f766e]" />
                            ) : r.action_type === "policy_updated" ? (
                              <ShieldCheck className="h-4 w-4 text-[#141413]" />
                            ) : (
                              <GitPullRequest className="h-4 w-4 text-[#c23e1b]" />
                            )}
                            <span className="font-mono text-xs font-semibold text-[#141413]">
                              {r.repo_full_name}
                              {r.pr_number ? ` #${r.pr_number}` : ""}
                            </span>
                          </div>
                          <div className="text-xs text-[#52514c] mt-0.5 font-mono">
                            {r.action_type} · {new Date(r.created_at).toLocaleString()}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-[#52514c]">
                          <div className="flex items-center gap-1 text-[#141413]">
                            <GitBranch className="h-3 w-3" />
                            {r.branch_name ?? "main"}
                          </div>
                          <div className="text-[11px] mt-0.5">
                            base: {(r.base_sha ?? "—").slice(0, 7)} · head:{" "}
                            {(r.head_sha ?? "—").slice(0, 7)}
                            {r.merge_commit_sha ? ` · merge: ${r.merge_commit_sha.slice(0, 7)}` : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          {r.status === "rolled_back" ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#efece4] border border-[#c6bfb0] font-mono text-[11px] text-[#52514c]">
                                <CheckCircle2 className="h-3 w-3 text-[#0f766e]" />
                                ROLLED BACK
                              </span>
                              {r.rollback_pr_url && (
                                <a
                                  href={r.rollback_pr_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex items-center gap-1 font-mono text-[11px] text-[#c23e1b] hover:underline"
                                >
                                  View Revert <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#0f766e]/10 border border-[#0f766e]/30 font-mono text-[11px] text-[#0f766e]">
                              ACTIVE
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {r.status === "active" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmReceipt(r);
                                setReason("Operator-initiated 1-click rollback");
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#c23e1b] text-white text-xs font-medium hover:bg-[#a63315] transition-colors"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              {actionLabel}
                            </button>
                          ) : (
                            <span className="text-xs font-mono text-[#52514c]">Completed</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </FeatureGate>

      {/* Confirmation Modal */}
      {confirmReceipt && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-xl border border-[#141413] max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-2xl text-[#141413]">Confirm 1-Click Rollback</h3>
            <p className="text-sm text-[#52514c]">
              You are rolling back{" "}
              <strong className="font-mono text-[#141413]">
                {confirmReceipt.repo_full_name} #{confirmReceipt.pr_number}
              </strong>{" "}
              ({confirmReceipt.action_type}). This action is logged to the workspace audit trail.
            </p>
            <div>
              <label className="block text-xs font-mono uppercase text-[#52514c] mb-1">
                Audit Reason
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#c6bfb0] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmReceipt(null)}
                className="px-3.5 py-2 rounded-md border border-[#c6bfb0] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmRollback}
                className="px-4 py-2 rounded-md bg-[#c23e1b] text-white text-xs font-medium hover:bg-[#a63315] disabled:opacity-50"
              >
                {busy ? "Rolling back..." : "Execute Rollback"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
