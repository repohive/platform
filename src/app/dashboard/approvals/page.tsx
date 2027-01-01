"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, FileDiff, ShieldCheck, XCircle } from "lucide-react";
import { Button } from "@repohive/ui-components";
import { useToastState } from "@/components/ToastScope";
import { decideApproval, fetchApprovals, type ApprovalItemDTO } from "@/lib/api";
import { triggerHaptic } from "@/lib/mobile-bridge";

function DiffBlock({ patch, summary }: { patch?: string | null; summary?: string }) {
  const text = (patch && patch.trim()) || (summary && summary.trim()) || "";
  if (!text) {
    return (
      <p className="text-xs font-mono text-muted italic">
        No diff preview was attached to this proposal. Open the run details to inspect the steps.
      </p>
    );
  }
  const lines = text.split("\n");
  return (
    <pre className="text-xs font-mono bg-panel text-panel-fg border border-panel-line rounded-lg p-3 overflow-x-auto max-h-96 leading-relaxed">
      {lines.map((line, i) => {
        const cls = line.startsWith("+") && !line.startsWith("+++")
          ? "text-ok-bright"
          : line.startsWith("-") && !line.startsWith("---")
            ? "text-accent"
            : line.startsWith("@@")
              ? "text-muted font-semibold"
              : "";
        return (
          <span key={i} className={`block ${cls}`}>
            {line || " "}
          </span>
        );
      })}
    </pre>
  );
}

export default function ApprovalsPage() {
  const [items, setItems] = useState<ApprovalItemDTO[]>([]);
  const [tab, setTab] = useState<"pending" | "decided">("pending");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await fetchApprovals("all"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load approval queue");
    } finally {
      setLoading(false);
    }
  }, [setError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleDecision(runId: string, decision: "approve" | "reject") {
    triggerHaptic("medium");
    setBusyId(runId);
    setNotice(null);
    setError(null);
    const customNote = (notes[runId] ?? "").trim();
    try {
      const updated = await decideApproval(
        runId,
        decision,
        customNote || (decision === "approve" ? "Approved from Approval Queue" : "Rejected from Approval Queue")
      );
      setItems((prev) => prev.map((it) => (it.run_id === updated.run_id ? updated : it)));
      triggerHaptic(decision === "approve" ? "success" : "warning");
      setNotice(
        decision === "approve"
          ? updated.status === "DONE"
            ? `Approved ${updated.agent} run on ${updated.repo_full_name}.`
            : `Approved ${updated.agent} run on ${updated.repo_full_name}. Pushing changes to GitHub.`
          : `Rejected ${updated.agent} run on ${updated.repo_full_name}.`
      );
    } catch (err) {
      triggerHaptic("error");
      setError(err instanceof Error ? err.message : "Decision failed");
    } finally {
      setBusyId(null);
    }
  }

  const pendingItems = items.filter((i) => i.decision === "pending");
  const decidedItems = items.filter((i) => i.decision !== "pending");
  const visibleItems = tab === "pending" ? pendingItems : decidedItems;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-muted">
            Change Review
          </p>
          <h1 className="font-display text-2xl sm:text-3xl text-ink mt-1">
            Approvals
          </h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            Review diffs before bots push branches or open pull requests. Approve to publish changes to GitHub, or reject to discard them.
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-md border border-line bg-stone font-mono text-xs text-ink shrink-0">
          {pendingItems.length} pending review
        </span>
      </div>

      {/* Filter tabs: Pending (default) vs Decided */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-2" aria-label="Approval filter">
        <Button
          aria-pressed={tab === "pending"}
          variant={tab === "pending" ? "secondary" : "ghost"}
          className="min-h-[44px]"
          type="button"
          onClick={() => setTab("pending")}
        >
          Pending review
          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-stone text-ink">
            {pendingItems.length}
          </span>
        </Button>
        <Button
          aria-pressed={tab === "decided"}
          variant={tab === "decided" ? "secondary" : "ghost"}
          className="min-h-[44px]"
          type="button"
          onClick={() => setTab("decided")}
        >
          History
          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-stone text-muted">
            {decidedItems.length}
          </span>
        </Button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
          Loading approvals...
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-8 text-center space-y-2">
          <p className="text-sm font-medium text-ink">
            {tab === "pending" ? "No runs waiting for approval" : "No past approval decisions yet"}
          </p>
          <p className="text-xs text-muted max-w-md mx-auto">
            {tab === "pending"
              ? "When a Fix or Build run produces a verified patch that requires sign-off before pushing, it will appear here with the full diff."
              : "Approved and rejected runs will be logged here for reference."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleItems.map((item) => {
            const isPending = item.decision === "pending";
            const isBusy = busyId === item.run_id;
            return (
              <article
                key={item.run_id}
                className="rounded-xl border border-line bg-surface p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-stone border border-line font-mono text-xs uppercase text-ink">
                        {item.agent}
                      </span>
                      <span className="font-mono text-xs font-semibold text-ink break-all">
                        {item.repo_full_name}
                      </span>
                      <Link
                        href={`/dashboard/runs/${item.run_id}`}
                        className="font-mono text-xs text-accent hover:underline"
                      >
                        Run {item.run_id.slice(0, 8)}
                      </Link>
                      {item.model && (
                        <span className="font-mono text-[11px] text-muted">
                          {item.model}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-ink">{item.summary}</p>
                    <p className="text-xs text-muted">
                      {new Date(item.created_at).toLocaleString()}
                      {item.verify_passed ? " · Verification passed" : " · Verification not run"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.decision === "approved" && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-ok/10 border border-ok/30 font-mono text-xs text-ok">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approved
                      </span>
                    )}
                    {item.decision === "rejected" && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-accent/10 border border-accent/30 font-mono text-xs text-accent-deep">
                        <XCircle className="h-3.5 w-3.5" />
                        Rejected
                      </span>
                    )}
                    {isPending && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-warn/10 border border-warn/30 font-mono text-xs text-ink">
                        <ShieldCheck className="h-3.5 w-3.5 text-warn" />
                        Awaiting review
                      </span>
                    )}
                  </div>
                </div>

                {item.small_model_warning && (
                  <div className="rounded-lg border border-warn/40 bg-warn/10 px-3.5 py-2.5 text-xs text-ink flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-warn shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{item.small_model_warning}</span>
                  </div>
                )}

                {item.files_changed && item.files_changed.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-muted font-mono">Files:</span>
                    {item.files_changed.map((f) => (
                      <span
                        key={f}
                        className="px-2 py-0.5 rounded bg-stone border border-line font-mono text-[11px] text-ink break-all"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-muted">
                    <FileDiff className="h-3.5 w-3.5" />
                    Proposed diff
                  </div>
                  <DiffBlock patch={item.patch} summary={item.diff_summary} />
                </div>

                {item.checks && item.checks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {item.checks.map((c, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-stone font-mono text-[11px] text-muted"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}

                {item.decision_note && !isPending && (
                  <p className="text-xs text-muted border-t border-line pt-3">
                    <strong className="text-ink">Note:</strong> {item.decision_note}
                  </p>
                )}

                {isPending && (
                  <div className="border-t border-line pt-4 space-y-3">
                    <div>
                      <label
                        htmlFor={`approval-note-${item.run_id}`}
                        className="block text-xs font-medium text-muted mb-1"
                      >
                        Review note <span className="font-normal">(optional)</span>
                      </label>
                      <input
                        id={`approval-note-${item.run_id}`}
                        type="text"
                        value={notes[item.run_id] ?? ""}
                        onChange={(e) =>
                          setNotes((prev) => ({ ...prev, [item.run_id]: e.target.value }))
                        }
                        placeholder="Add context for approving or rejecting..."
                        className="rh-input rh-width-full"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        className="min-h-[44px]"
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDecision(item.run_id, "approve")}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {isBusy ? "Submitting..." : "Approve & Push"}
                      </Button>
                      <Button
                        variant="secondary"
                        className="min-h-[44px]"
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDecision(item.run_id, "reject")}
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
