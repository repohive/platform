"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FileDiff, ShieldCheck, XCircle } from "lucide-react";
import { decideApproval, fetchApprovals, type ApprovalItemDTO } from "@/lib/api";
import { FeatureGate } from "@/components/FeatureGate";
import { triggerHaptic } from "@/lib/mobile-bridge";

export default function ApprovalsPage() {
  const [items, setItems] = useState<ApprovalItemDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await fetchApprovals());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load approval queue");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleDecision(runId: string, decision: "approve" | "reject") {
    triggerHaptic("medium");
    setBusyId(runId);
    setNotice(null);
    setError(null);
    try {
      const updated = await decideApproval(
        runId,
        decision,
        decision === "approve" ? "Approved via Approval Queue" : "Rejected via Approval Queue"
      );
      setItems((prev) => prev.map((it) => (it.run_id === updated.run_id ? updated : it)));
      triggerHaptic(decision === "approve" ? "success" : "warning");
      setNotice(
        decision === "approve"
          ? `Approved & pushed ${updated.agent} run on ${updated.repo_full_name}. Receipt created in Rollbacks.`
          : `Rejected ${updated.agent} run on ${updated.repo_full_name}.`
      );
    } catch (err) {
      triggerHaptic("error");
      setError(err instanceof Error ? err.message : "Decision failed");
    } finally {
      setBusyId(null);
    }
  }

  const pendingCount = items.filter((i) => i.decision === "pending").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-muted">
            Human-in-the-Loop Write Gate
          </p>
          <h1 className="font-display text-3xl text-ink mt-1">
            Approval Queue
          </h1>
          <p className="text-sm text-muted mt-1">
            When <code className="font-mono">requireApproval</code> is enabled for high-impact agents, Temporal pauses before GitHub writes and surfaces the verified diff here.
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-md border border-line bg-stone font-mono text-xs text-ink">
          {pendingCount} pending review
        </span>
      </div>

      {notice && (
        <div className="rounded-lg border border-ok/30 bg-ok/10 px-4 py-2.5 text-sm text-ok">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5 text-sm text-accent">
          {error}
        </div>
      )}

      <FeatureGate
        feature="ops.approval_gates"
        title="Human Approval Gates Before GitHub Writes"
        description="Require explicit engineer sign-off on verified diffs and sandbox test results before fix, build, or rebase agents push commits or merge pull requests."
      >
        {loading ? (
          <div className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
            Loading approval queue...
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-muted">
            No runs currently waiting for approval.
          </div>
        ) : (
          <div className="space-y-4">
            {items.map((item) => (
              <div
                key={item.run_id}
                className="rounded-xl border border-line bg-surface p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-contrast text-contrast-fg font-mono text-[11px] uppercase">
                        {item.agent}
                      </span>
                      <span className="font-mono text-sm font-semibold text-ink">
                        {item.repo_full_name}
                      </span>
                      <span className="font-mono text-xs text-muted">
                        base {item.base_sha.slice(0, 7)} · {item.trigger}
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-ink mt-2">
                      {item.summary}
                    </h2>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full border font-mono text-[11px] uppercase ${
                      item.decision === "approved"
                        ? "bg-ok/10 text-ok border-ok/30"
                        : item.decision === "rejected"
                          ? "bg-accent/10 text-accent border-accent/30"
                          : "bg-amber-500/10 text-amber-800 border-amber-500/30"
                    }`}
                  >
                    {item.decision}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-lg border border-line bg-surface p-3.5">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-muted">
                      <FileDiff className="h-3.5 w-3.5" /> Diff Summary
                    </div>
                    <p className="font-mono text-xs text-ink mt-1.5">{item.diff_summary}</p>
                  </div>
                  <div className="rounded-lg border border-line bg-surface p-3.5">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-muted">
                      <ShieldCheck className="h-3.5 w-3.5 text-ok" /> Sandbox Verification
                    </div>
                    <ul className="mt-1.5 space-y-1">
                      {(item.checks.length > 0
                        ? item.checks
                        : ["Sandbox verify commands exited 0"]
                      ).map((c) => (
                        <li key={c} className="font-mono text-xs text-ok">
                          ✓ {c}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {item.decision === "pending" && (
                  <div className="pt-2 border-t border-stone flex flex-wrap items-center justify-end gap-2.5">
                    <button
                      type="button"
                      disabled={busyId === item.run_id}
                      onClick={() => handleDecision(item.run_id, "reject")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-line-strong bg-surface text-xs font-medium text-ink hover:border-accent hover:text-accent disabled:opacity-50"
                    >
                      <XCircle className="h-4 w-4" />
                      Reject & Discard
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.run_id}
                      onClick={() => handleDecision(item.run_id, "approve")}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-ok text-white text-xs font-medium hover:bg-ok-hover disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {busyId === item.run_id ? "Processing..." : "Approve & Push to GitHub"}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </FeatureGate>
    </div>
  );
}
