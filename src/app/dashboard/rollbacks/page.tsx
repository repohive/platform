"use client";
import { useToastState } from "@/components/ToastScope";

import { useCallback, useEffect, useId, useRef, useState } from "react";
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
import { Button } from "@repohive/ui-components";

export default function RollbacksPage() {
  const [receipts, setReceipts] = useState<WriteActionReceiptDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmReceipt, setConfirmReceipt] = useState<WriteActionReceiptDTO | null>(null);
  const [reason, setReason] = useState("Operator-initiated 1-click rollback");
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dialogTitleId = useId();
  const reasonInputId = useId();
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (confirmReceipt) {
      triggerRef.current = document.activeElement as HTMLElement | null;
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      triggerRef.current?.focus();
    }
  }, [confirmReceipt]);
  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");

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
      const strategy =
        confirmReceipt.action_type === "pr_merged"
          ? "revert_merged_pr"
          : confirmReceipt.action_type === "policy_updated"
            ? "restore_policy"
            : "close_pr_delete_branch";
      const updated = await executeRollback(confirmReceipt.id, { strategy, reason });
      setReceipts((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setNotice(
        updated.rollback_pr_url
          ? `Rollback complete for ${updated.repo_full_name}. Revert PR ready.`
          : `Rolled back ${updated.repo_full_name}${updated.pr_number ? ` PR #${updated.pr_number}` : ""} cleanly.`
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
        <p className="font-mono text-xs uppercase tracking-wider text-muted">
          Safety & Recovery
        </p>
        <h1 className="font-display text-2xl sm:text-3xl text-ink mt-1">
          Rollback & Write-Gate Receipts
        </h1>
        <p className="text-sm text-muted mt-1">
          Every external GitHub write through <code className="font-mono">GitHubWriteGate</code> records an immutable receipt with exact base, head, and merge SHAs for instant 1-click rollback.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rh-card rh-card-padding-md">
          <div className="font-mono text-[11px] uppercase text-muted">Recorded Receipts</div>
          <div className="text-2xl font-semibold text-ink mt-1">{receipts.length}</div>
        </div>
        <div className="rh-card rh-card-padding-md">
          <div className="font-mono text-[11px] uppercase text-muted">Rollback-Ready</div>
          <div className="text-2xl font-semibold text-ok mt-1">{activeCount}</div>
        </div>
        <div className="rh-card rh-card-padding-md">
          <div className="font-mono text-[11px] uppercase text-muted">Rolled Back</div>
          <div className="text-2xl font-semibold text-accent mt-1">{rolledBackCount}</div>
        </div>
      </div>

      <FeatureGate
        feature="ops.rollback_pr"
        title="1-Click PR Rollback & Automated Revert"
        description="Close open agent PRs and delete branches, open automated git revert PRs for merged agent changes, or restore prior .agents/policy.json snapshots in a single click."
      >
        <div className="md:hidden space-y-3">
          {loading ? (
            <div className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">Loading recovery receipts...</div>
          ) : receipts.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface p-6 text-center space-y-1.5">
              <p className="text-sm font-medium text-ink">No bot changes recorded yet</p>
              <p className="text-xs text-muted">
                Every pull request or policy update a RepoHive bot makes leaves a receipt here so you can close, revert, or restore it in one click.
              </p>
            </div>
          ) : (
            receipts.map((r) => {
              const actionLabel =
                r.action_type === "pr_merged"
                  ? "Revert Merged PR"
                  : r.action_type === "policy_updated"
                    ? "Restore Policy"
                    : "Close PR & Delete Branch";
              return (
                <div key={r.id} className="rounded-xl border border-line bg-surface p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-ink break-all">
                        {r.repo_full_name}{r.pr_number ? ` #${r.pr_number}` : ""}
                      </div>
                      <div className="text-xs text-muted mt-0.5">
                        {r.action_type.replaceAll("_", " ")} · {new Date(r.created_at).toLocaleString()}
                      </div>
                    </div>
                    <span className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded font-mono text-[11px] border ${r.status === "rolled_back" ? "bg-stone border-line-strong text-muted" : "bg-ok/10 border-ok/30 text-ok"}`}>
                      {r.status === "rolled_back" ? "ROLLED BACK" : "ACTIVE"}
                    </span>
                  </div>
                  <div className="font-mono text-xs text-muted break-all">
                    Branch: {r.branch_name ?? "main"} · head {(r.head_sha ?? "—").slice(0, 7)}
                  </div>
                  {r.status === "active" && (
                    <Button
                      variant="primary"
                      className="w-full min-h-[44px] justify-center"
                      type="button"
                      onClick={() => {
                        setConfirmReceipt(r);
                        setReason("Operator-initiated 1-click rollback");
                      }}
                    >
                      <RotateCcw className="h-4 w-4" />
                      {actionLabel}
                    </Button>
                  )}
                </div>
              );
            })
          )}
        </div>
        <div className="hidden md:block rh-card rh-overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone text-xs font-mono uppercase text-muted border-b border-line">
                <tr>
                  <th className="px-4 py-3">Action & Repository</th>
                  <th className="px-4 py-3">Branch & SHAs</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">1-Click Recovery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-muted">
                      Loading receipts...
                    </td>
                  </tr>
                ) : receipts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-muted">
                      No bot changes recorded yet. Every pull request or policy update made by a RepoHive bot leaves a recovery receipt here so you can close, revert, or restore it in one click.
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
                      <tr key={r.id} className="hover:bg-surface">
                        <td className="px-4 py-3.5">
                          <div className="rh-display-flex-row rh-items-center rh-gap-8">
                            {r.action_type === "pr_merged" ? (
                              <GitMerge className="h-4 w-4 text-ok" />
                            ) : r.action_type === "policy_updated" ? (
                              <ShieldCheck className="h-4 w-4 text-ink" />
                            ) : (
                              <GitPullRequest className="h-4 w-4 text-accent" />
                            )}
                            <span className="font-mono text-xs font-semibold text-ink">
                              {r.repo_full_name}
                              {r.pr_number ? ` #${r.pr_number}` : ""}
                            </span>
                          </div>
                          <div className="text-xs text-muted mt-0.5 font-mono">
                            {r.action_type} · {new Date(r.created_at).toLocaleString()}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-muted">
                          <div className="flex items-center gap-1 text-ink">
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
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone border border-line-strong font-mono text-[11px] text-muted">
                                <CheckCircle2 className="h-3 w-3 text-ok" />
                                ROLLED BACK
                              </span>
                              {r.rollback_pr_url && (
                                <a
                                  href={r.rollback_pr_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex items-center gap-1 font-mono text-[11px] text-accent hover:underline"
                                >
                                  View Revert <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-ok/10 border border-ok/30 font-mono text-[11px] text-ok">
                              ACTIVE
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {r.status === "active" ? (
                            <Button
                              variant="primary"
                              size="sm"
                              type="button"
                              onClick={() => {
                                setConfirmReceipt(r);
                                setReason("Operator-initiated 1-click rollback");
                              }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              {actionLabel}
                            </Button>
                          ) : (
                            <span className="text-xs font-mono text-muted">Completed</span>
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

      {/* Confirmation Modal (native <dialog> for WCAG focus trap, Escape, aria-labelledby) */}
      <dialog
        ref={dialogRef}
        aria-labelledby={dialogTitleId}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) setConfirmReceipt(null);
        }}
        className="backdrop:bg-black/50 bg-transparent p-4 max-w-md w-full m-auto"
      >
        {confirmReceipt && (
          <div className="bg-surface rounded-xl border border-ink w-full p-6 space-y-4">
            <h3 id={dialogTitleId} className="font-display text-2xl text-ink">
              Confirm 1-Click Rollback
            </h3>
            <p className="text-sm text-muted">
              You are rolling back{" "}
              <strong className="font-mono text-ink">
                {confirmReceipt.repo_full_name}
                {confirmReceipt.pr_number ? ` #${confirmReceipt.pr_number}` : ""}
              </strong>{" "}
              ({confirmReceipt.action_type}). This action is logged to the workspace audit trail.
            </p>
            <div>
              <label
                htmlFor={reasonInputId}
                className="block text-xs font-mono uppercase text-muted mb-1"
              >
                Audit Reason
              </label>
              <input
                id={reasonInputId}
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="rh-input rh-width-full"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                size="sm"
                type="button"
                disabled={busy}
                onClick={() => setConfirmReceipt(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                type="button"
                disabled={busy}
                onClick={handleConfirmRollback}
              >
                {busy ? "Rolling back..." : "Execute Rollback"}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
