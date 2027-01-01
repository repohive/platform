"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Coins,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { Shell, StatusBadge } from "@/components/Shell";
import { fetchRunDetail } from "@/lib/api";
import type { AgentRun, RunStep } from "@/lib/demo-data";

type ExtendedRunStep = RunStep & {
  input?: Record<string, unknown> | null;
};

type ExtendedRunDetail = AgentRun & {
  steps: ExtendedRunStep[];
  cost_usd?: string | number | null;
  trigger_type?: string | null;
  trigger_event?: string | null;
  error_class?: string | null;
  error_message?: string | null;
  pr_url?: string | null;
  model?: string | null;
};

type ContractCriterion = {
  id: string;
  description: string;
  required?: boolean;
  source?: string;
};

type TaskContractData = {
  objective?: string;
  acceptance_criteria?: ContractCriterion[];
  verify_commands?: string[];
  file_scope?: string[];
};

type GateAttemptData = {
  attempt: number;
  accepted: boolean;
  reasons?: string[];
  files_changed?: string[];
  diff_lines?: number;
  verify_status?: string;
};

type EvidenceData = {
  criteria_evidence?: Record<string, string>;
  files_changed?: string[];
  diff_lines?: number;
  verify_status?: string;
  commands_run?: Array<{ command: string; exit_code: number; output_excerpt?: string }>;
};

const TERMINAL_STATUSES = new Set(["DONE", "FAILED", "CANCELED"]);

function stepBadgeClass(kind: string): string {
  if (kind === "finish_accepted") return "bg-ok/15 text-ok border border-ok/30";
  if (kind === "finish_rejected") return "bg-accent/15 text-accent border border-accent/30";
  if (kind === "task_contract") return "bg-amber-500/15 text-amber-700 border border-amber-500/30";
  return "bg-stone text-ink";
}

function stepArgSubtitle(step: ExtendedRunStep): string | null {
  const inp = step.input as Record<string, unknown> | undefined | null;
  if (!inp) return null;
  if (step.kind === "tool_call") {
    const tool = typeof inp.tool === "string" ? inp.tool : "";
    const args = (inp.args && typeof inp.args === "object" ? inp.args : {}) as Record<string, unknown>;
    const detail =
      (typeof args.path === "string" && args.path) ||
      (typeof args.command === "string" && args.command) ||
      (typeof args.pattern === "string" && `/${args.pattern}/`) ||
      (Array.isArray(args.paths) && args.paths.length > 0 ? args.paths.join(", ") : "");
    return detail ? `${tool} · ${detail}` : tool || null;
  }
  if (step.kind === "finish_accepted" || step.kind === "finish_rejected") {
    const attempt = inp.attempt;
    return typeof attempt === "number" ? `attempt #${attempt}` : null;
  }
  return null;
}

function StepOutput({ kind, output }: { kind: string; output: Record<string, unknown> }) {
  const json = JSON.stringify(output, null, 2);
  const lineCount = json.split("\n").length;
  const shouldCollapse = kind.toLowerCase().includes("policy") || lineCount > 18 || json.length > 900;

  if (shouldCollapse) {
    return (
      <details className="mt-2 rounded border border-panel-line bg-panel">
        <summary className="cursor-pointer select-none px-3 py-2 text-xs font-mono text-panel-fg hover:text-white min-h-[40px] flex items-center">
          {kind.toLowerCase().includes("policy")
            ? `View policy snapshot (${lineCount} lines)`
            : `View step output (${lineCount} lines)`}
        </summary>
        <pre className="text-xs text-panel-fg overflow-x-auto p-3 border-t border-panel-line max-h-96">
          {json}
        </pre>
      </details>
    );
  }

  return (
    <pre className="mt-2 text-xs text-panel-fg overflow-x-auto bg-panel p-2.5 rounded">
      {json}
    </pre>
  );
}

export default function RunDetailPage() {
  const params = useParams<{ id: string }>();
  const [run, setRun] = useState<ExtendedRunDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!params?.id) return;
      setLoading(true);
      setNotFound(false);
      try {
        const res = await fetchRunDetail(params.id);
        if (!active) return;
        setRun({ ...(res.data.run as AgentRun), steps: (res.data.steps ?? []) as ExtendedRunStep[] } as ExtendedRunDetail);
      } catch {
        if (!active) return;
        setRun(null);
        setNotFound(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [params?.id]);

  const verifyStep = run?.steps?.find((s) => s.kind === "verify");
  const contractStep = run?.steps?.find((s) => s.kind === "task_contract");
  const proposalStep = run?.steps?.find((s) => s.kind === "agent_loop");
  const acceptedStep = run?.steps?.find((s) => s.kind === "finish_accepted");
  const isFinished = run ? TERMINAL_STATUSES.has(run.status) : false;

  const contractData = (
    (contractStep?.output as Record<string, unknown> | undefined)?.contract ??
    (proposalStep?.output as Record<string, unknown> | undefined)?.contract ??
    null
  ) as TaskContractData | null;

  const modelWarning = (
    (contractStep?.output as Record<string, unknown> | undefined)?.model_warning ??
    (proposalStep?.output as Record<string, unknown> | undefined)?.model_warning ??
    null
  ) as string | null;

  const attemptsFromSteps: GateAttemptData[] = (run?.steps ?? [])
    .filter((s) => s.kind === "finish_rejected" || s.kind === "finish_accepted")
    .map((s) => ((s.output as Record<string, unknown> | undefined)?.attempt ?? null) as GateAttemptData | null)
    .filter((a): a is GateAttemptData => a !== null);

  const proposalAttempts = (
    (proposalStep?.output as Record<string, unknown> | undefined)?.attempts ?? []
  ) as GateAttemptData[];

  const gateAttempts: GateAttemptData[] =
    attemptsFromSteps.length > 0 ? attemptsFromSteps : proposalAttempts;

  const evidenceData = (
    (acceptedStep?.output as Record<string, unknown> | undefined)?.evidence ??
    (proposalStep?.output as Record<string, unknown> | undefined)?.evidence ??
    null
  ) as EvidenceData | null;

  return (
    <Shell>
      <div className="mb-4">
        <Link
          href="/dashboard/runs"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm text-muted hover:text-ink transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Runs
        </Link>
      </div>

      {loading ? (
        <div className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
          Loading run details...
        </div>
      ) : notFound || !run ? (
        <div className="rounded-xl border border-line bg-surface p-8 text-center space-y-3">
          <h1 className="font-display text-2xl text-ink">Run not found</h1>
          <p className="text-sm text-muted">
            We couldn&apos;t find this run in your workspace. It may have been removed or belong to another workspace.
          </p>
          <Link href="/dashboard/runs" className="rh-button rh-button-primary min-h-[44px] inline-flex">
            View all runs
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-xl border border-line bg-surface p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="font-display text-2xl sm:text-3xl text-ink capitalize">
                    {run.agent} Run
                  </h1>
                  <StatusBadge status={run.status} />
                </div>
                <p className="font-mono text-xs text-muted mt-1 break-all">
                  ID: {run.id} · Trigger: {run.trigger_type ?? run.trigger_event ?? "manual"}
                  {run.model ? ` · Model: ${run.model}` : ""}
                </p>
              </div>
              {run.pr_url && (
                <a
                  href={run.pr_url}
                  target="_blank"
                  rel="noreferrer"
                  className="rh-button rh-button-secondary min-h-[44px]"
                >
                  Open Pull Request
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-line text-xs">
              <div className="flex items-center gap-2 text-muted">
                <Clock className="h-4 w-4 shrink-0" />
                <span>Started: {run.started_at ? new Date(run.started_at).toLocaleString() : "—"}</span>
              </div>
              <div className="flex items-center gap-2 text-muted">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Finished: {run.finished_at ? new Date(run.finished_at).toLocaleString() : "In progress"}
                </span>
              </div>
              <div className="flex items-center gap-2 text-muted">
                <Coins className="h-4 w-4 shrink-0" />
                <span>Estimated cost: ${Number(run.cost_usd ?? 0).toFixed(4)}</span>
              </div>
            </div>
          </div>

          {modelWarning && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-sm text-ink-soft">{modelWarning}</p>
            </div>
          )}

          {run.status === "FAILED" && (
            <div
              role="alert"
              className="rounded-xl border border-accent/40 bg-accent/10 p-4 sm:p-5 flex items-start gap-3"
            >
              <AlertCircle className="h-5 w-5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 min-w-0">
                <h2 className="text-sm font-semibold text-ink">
                  Run failed{run.error_class ? ` (${run.error_class})` : ""}
                </h2>
                <p className="text-sm text-ink-soft break-words">
                  {run.error_message ||
                    (run.report && typeof (run.report as Record<string, unknown>).error === "string"
                      ? String((run.report as Record<string, unknown>).error)
                      : "This run ended with an error, but no detailed message was recorded. Check the execution steps and server logs below.")}
                </p>
              </div>
            </div>
          )}

          {(contractData || gateAttempts.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {contractData && (
                <div className="rh-card rh-card-padding-lg space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted">
                    <ClipboardCheck className="h-4 w-4" />
                    Task Contract
                  </div>
                  {contractData.objective && (
                    <p className="text-sm text-ink font-medium">{contractData.objective}</p>
                  )}
                  {contractData.acceptance_criteria && contractData.acceptance_criteria.length > 0 && (
                    <ul className="space-y-2 text-xs">
                      {contractData.acceptance_criteria.map((c) => {
                        const ev = evidenceData?.criteria_evidence?.[c.id];
                        return (
                          <li key={c.id} className="rounded-lg border border-line bg-paper p-2.5 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-semibold text-ink">{c.id}</span>
                              {ev && (
                                <span className="text-[11px] font-medium text-ok">Evidence recorded</span>
                              )}
                            </div>
                            <p className="text-ink-soft">{c.description}</p>
                            {ev && (
                              <p className="font-mono text-[11px] text-muted bg-surface rounded px-2 py-1 break-words">
                                {ev}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {gateAttempts.length > 0 && (
                <div className="rh-card rh-card-padding-lg space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted">
                    {gateAttempts.some((a) => a.accepted) ? (
                      <ShieldCheck className="h-4 w-4 text-ok" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-accent" />
                    )}
                    Completion Gate ({gateAttempts.length} {gateAttempts.length === 1 ? "attempt" : "attempts"})
                  </div>
                  <ol className="space-y-2.5 text-xs">
                    {gateAttempts.map((att) => (
                      <li key={att.attempt} className="rounded-lg border border-line bg-paper p-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-ink">Attempt #{att.attempt}</span>
                          <span
                            className={`px-2 py-0.5 rounded font-mono text-[11px] ${
                              att.accepted
                                ? "bg-ok/15 text-ok"
                                : "bg-accent/15 text-accent"
                            }`}
                          >
                            {att.accepted ? "Accepted" : "Rejected"}
                          </span>
                        </div>
                        <p className="text-muted">
                          Files changed: {att.files_changed?.length ?? 0} · Diff lines: {att.diff_lines ?? 0} · Verify:{" "}
                          <span className="font-mono">{att.verify_status ?? "skipped"}</span>
                        </p>
                        {att.reasons && att.reasons.length > 0 && (
                          <ul className="list-disc pl-4 space-y-1 text-accent">
                            {att.reasons.map((r, i) => (
                              <li key={i} className="break-words whitespace-pre-wrap">
                                {r}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rh-card rh-card-padding-lg">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-muted mb-4">
                Execution Steps ({run.steps?.length ?? 0})
              </h2>
              {!run.steps || run.steps.length === 0 ? (
                <p className="text-sm text-muted">No steps recorded for this run yet.</p>
              ) : (
                <ol className="space-y-3">
                  {run.steps.map((step, idx) => {
                    const subtitle = stepArgSubtitle(step);
                    return (
                      <li key={step.id ?? idx} className="rounded-lg border border-line bg-paper p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="font-mono text-xs px-2 py-0.5 rounded bg-stone text-ink">
                              #{step.seq ?? idx + 1}
                            </span>
                            <span className={`font-mono text-xs font-semibold px-2 py-0.5 rounded ${stepBadgeClass(step.kind)}`}>
                              {step.kind}
                            </span>
                            {subtitle && (
                              <span className="font-mono text-xs text-muted truncate max-w-[260px]">
                                {subtitle}
                              </span>
                            )}
                          </div>
                          {step.cost_tokens > 0 && (
                            <span className="text-xs font-mono text-muted">
                              {step.cost_tokens.toLocaleString()} tokens
                            </span>
                          )}
                        </div>
                        {step.output && (
                          <StepOutput kind={step.kind} output={step.output as Record<string, unknown>} />
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>

            <div className="space-y-6">
              {evidenceData?.commands_run && evidenceData.commands_run.length > 0 && (
                <div className="rh-card rh-card-padding-lg">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-muted mb-3">
                    Observed Commands ({evidenceData.commands_run.length})
                  </h2>
                  <ul className="space-y-2 text-xs">
                    {evidenceData.commands_run.map((cmd, i) => (
                      <li key={i} className="rounded-lg border border-line bg-paper p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2 font-mono">
                          <span className="text-ink truncate">{cmd.command}</span>
                          <span className={cmd.exit_code === 0 ? "text-ok" : "text-accent"}>
                            exit {cmd.exit_code}
                          </span>
                        </div>
                        {cmd.output_excerpt && (
                          <pre className="text-[11px] text-panel-fg bg-panel rounded p-2 overflow-x-auto max-h-32 whitespace-pre-wrap">
                            {cmd.output_excerpt}
                          </pre>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="rh-card rh-card-padding-lg">
                <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted mb-3">
                  <Terminal className="h-4 w-4" />
                  Verify Command Output
                </div>
                <pre className="text-xs text-ok-bright bg-panel border border-panel-line rounded-lg p-4 overflow-x-auto whitespace-pre-wrap">
                  {verifyStep?.output
                    ? JSON.stringify(verifyStep.output, null, 2)
                    : isFinished
                      ? "No verification command output was recorded for this run."
                      : "Verification output will appear once checks run."}
                </pre>
              </div>

              <div className="rh-card rh-card-padding-lg">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-muted mb-3">
                  Run Report &amp; Summary
                </h2>
                <pre className="text-xs text-panel-fg bg-panel border border-panel-line rounded-lg p-4 overflow-x-auto whitespace-pre-wrap">
                  {run.report
                    ? JSON.stringify(run.report, null, 2)
                    : isFinished
                      ? "No structured report was recorded for this run."
                      : "Report will appear once the run finishes."}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
