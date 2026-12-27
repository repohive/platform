"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  RefreshCw,
  Share2,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import { Shell, StatusBadge } from "@/components/Shell";
import { useToastState } from "@/components/ToastScope";
import { decideApproval, fetchRunDetail } from "@/lib/api";
import { shareItem, triggerHaptic } from "@/lib/mobile-bridge";
import type { AgentRun, RunStep } from "@/lib/demo-data";
import { Button } from "@repohive/ui-components";

export default function RunDetailPage() {
  const params = useParams<{ id: string }>();
  const runId = params.id;
  const [run, setRun] = useState<AgentRun | null>(null);
  const [steps, setSteps] = useState<RunStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [deciding, setDeciding] = useState<"approve" | "reject" | null>(null);
  const [shareLabel, setShareLabel] = useState<string | null>(null);
  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetchRunDetail(runId);
      setRun(res.data.run);
      setSteps(res.data.steps);
    } catch (err) {
      setRun(null);
      setSteps([]);
      setLoadError(err instanceof Error ? err.message : "Failed to load run details.");
    } finally {
      setLoading(false);
    }
  }, [runId]);

  useEffect(() => {
    void load();
  }, [load]);

  const verifyStep = steps.find((s) => s.kind === "run_verify_commands" || s.seq === 101);

  async function handleDecision(decision: "approve" | "reject") {
    if (!run) return;
    setDeciding(decision);
    setNotice(null);
    setError(null);
    try {
      const updated = await decideApproval(run.id, decision, note.trim());
      triggerHaptic("success");
      setNote("");
      setNotice(
        decision === "approve"
          ? "Approval recorded and signaled to the workflow. GitHub writes will resume shortly."
          : "Run write gate rejected and workflow canceled."
      );
      setRun((prev) => (prev ? { ...prev, status: updated.status as AgentRun["status"] } : prev));
      void load();
    } catch (err) {
      triggerHaptic("error");
      setError(
        err instanceof Error
          ? err.message
          : "Could not submit decision. Confirm your signed-in GitHub account has maintainer access."
      );
    } finally {
      setDeciding(null);
    }
  }

  async function handleShare() {
    if (!run) return;
    const url =
      typeof window !== "undefined"
        ? window.location.href
        : `https://platform.repohive.stashdev.com/dashboard/runs/${run.id}`;
    const outcome = await shareItem({
      title: `RepoHive ${run.agent} run`,
      text: `RepoHive ${run.agent} run (${run.status}) — ${run.id.slice(0, 8)}`,
      url,
    });
    if (outcome === "copied") {
      setShareLabel("Link copied");
    } else if (outcome === "native" || outcome === "web-share") {
      setShareLabel("Shared");
    }
    setTimeout(() => setShareLabel(null), 2500);
  }

  return (
    <Shell>
      <Link
        href="/dashboard/runs"
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink mb-4"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Agent Runs
      </Link>

      {loading ? (
        <div className="p-8 rounded-xl border border-line bg-surface text-sm text-muted">
          Loading run details...
        </div>
      ) : loadError || !run ? (
        <div
          role="alert"
          className="p-6 rounded-xl border border-accent/40 bg-accent/10 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="text-sm text-ink">
            <strong>Could not load run details.</strong>{" "}
            <span className="text-muted">{loadError ?? "Run not found."}</span>
          </div>
          <Button size="sm" variant="secondary" type="button" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="p-6 rounded-xl border border-line bg-surface flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="rh-display-flex-row rh-items-center rh-gap-12">
                <h1 className="text-xl font-semibold font-mono">{run.id}</h1>
                <StatusBadge status={run.status} />
              </div>
              <div className="text-sm text-muted mt-2 space-x-4">
                <span>
                  Agent: <strong className="text-ink font-mono">{run.agent}</strong>
                </span>
                <span>
                  Workflow: <code className="text-muted">{run.workflow_id}</code>
                </span>
                <span>
                  Base SHA: <code className="text-ink-soft">{run.base_sha.slice(0, 12)}</code>
                </span>
              </div>
              <div className="text-xs text-muted mt-1">Trigger: {run.trigger}</div>
            </div>

            <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-gap-8">
              <Button size="sm" type="button" onClick={() => void handleShare()}>
                {shareLabel ? (
                  <Check className="h-3.5 w-3.5 text-ok" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
                {shareLabel ?? "Share Run"}
              </Button>
            </div>

            {run.status === "VERIFYING" && (
              <div className="w-full mt-2 p-4 rounded-lg border border-warn/30 bg-warn/10 space-y-3">
                <div className="flex items-start gap-2 text-xs text-ink">
                  <ShieldCheck className="h-4 w-4 text-warn shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium">Write Approval Gate</p>
                    <p className="text-muted mt-0.5">
                      Verified using your signed-in workspace session and GitHub maintainer permissions (no personal access token required).
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional review note..."
                    className="rh-input rh-input-sm flex-1 min-w-[200px]"
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    type="button"
                    disabled={deciding !== null}
                    onClick={() => void handleDecision("approve")}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {deciding === "approve" ? "Approving..." : "Approve Write"}
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    type="button"
                    disabled={deciding !== null}
                    onClick={() => void handleDecision("reject")}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {deciding === "reject" ? "Rejecting..." : "Reject"}
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rh-card rh-card-padding-lg">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-muted mb-4">
                Step Timeline
              </h2>
              <ol className="space-y-3">
                {steps.map((step) => (
                  <li key={step.id} className="p-3.5 rounded-lg border border-line bg-paper">
                    <div className="rh-display-flex-row rh-items-center rh-justify-between">
                      <div className="rh-display-flex-row rh-items-center rh-gap-8">
                        <CheckCircle2 className="h-4 w-4 text-ok" />
                        <span className="font-mono text-xs font-medium">
                          #{step.seq} {step.kind}
                        </span>
                      </div>
                      {step.cost_tokens > 0 && (
                        <span className="text-xs text-muted">
                          {step.cost_tokens.toLocaleString()} tokens
                        </span>
                      )}
                    </div>
                    {step.output && (
                      <pre className="mt-2 text-xs text-panel-fg overflow-x-auto bg-panel p-2.5 rounded">
                        {JSON.stringify(step.output, null, 2)}
                      </pre>
                    )}
                  </li>
                ))}
              </ol>
            </div>

            <div className="space-y-6">
              <div className="rh-card rh-card-padding-lg">
                <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted mb-3">
                  <Terminal className="h-4 w-4" />
                  Verify Command Output
                </div>
                <pre className="text-xs text-ok-bright bg-panel border border-panel-line rounded-lg p-4 overflow-x-auto whitespace-pre-wrap">
                  {verifyStep?.output
                    ? JSON.stringify(verifyStep.output, null, 2)
                    : "No verify step output recorded yet."}
                </pre>
              </div>

              <div className="rh-card rh-card-padding-lg">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-muted mb-3">
                  Structured Pydantic Report &amp; Diff Summary
                </h2>
                <pre className="text-xs text-panel-fg bg-panel border border-panel-line rounded-lg p-4 overflow-x-auto">
                  {run.report
                    ? JSON.stringify(run.report, null, 2)
                    : "Report will appear once the agent loop finishes."}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
