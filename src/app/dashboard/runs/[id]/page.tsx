"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check, CheckCircle2, Share2, ShieldCheck, Terminal } from "lucide-react";
import { Shell, StatusBadge } from "@/components/Shell";
import { approveRunWrite, fetchRunDetail } from "@/lib/api";
import { shareItem, triggerHaptic } from "@/lib/mobile-bridge";
import type { AgentRun, RunStep } from "@/lib/demo-data";

export default function RunDetailPage() {
  const params = useParams<{ id: string }>();
  const runId = params.id;
  const [run, setRun] = useState<AgentRun | null>(null);
  const [steps, setSteps] = useState<RunStep[]>([]);
  const [demo, setDemo] = useState(false);
  const [token, setToken] = useState("");
  const [approveMsg, setApproveMsg] = useState<string | null>(null);
  const [shareLabel, setShareLabel] = useState<string | null>(null);

  useEffect(() => {
    void fetchRunDetail(runId).then((res) => {
      setRun(res.data.run);
      setSteps(res.data.steps);
      setDemo(res.demo);
    });
  }, [runId]);

  const verifyStep = steps.find((s) => s.kind === "run_verify_commands" || s.seq === 101);

  async function handleApprove(e: React.FormEvent) {
    e.preventDefault();
    if (!run || !token.trim()) return;
    setApproveMsg(null);
    try {
      await approveRunWrite(run.id, token.trim());
      triggerHaptic("success");
      setApproveMsg("Maintainer approval signal sent to Temporal workflow.");
      setToken("");
    } catch (err) {
      triggerHaptic("error");
      setApproveMsg(`Approval failed: ${String(err)}`);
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
    <Shell demo={demo}>
      <Link
        href="/dashboard/runs"
        className="inline-flex items-center gap-1.5 text-sm text-[#93a4be] hover:text-white mb-4"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Agent Runs
      </Link>

      {!run ? (
        <div className="p-8 rounded-xl border border-[#243047] bg-[#111827] text-sm text-[#93a4be]">
          Loading run details...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="p-6 rounded-xl border border-[#243047] bg-[#111827] flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-xl font-semibold font-mono">{run.id}</h1>
                <StatusBadge status={run.status} />
              </div>
              <div className="text-sm text-[#93a4be] mt-2 space-x-4">
                <span>
                  Agent: <strong className="text-white font-mono">{run.agent}</strong>
                </span>
                <span>
                  Workflow: <code className="text-sky-300">{run.workflow_id}</code>
                </span>
                <span>
                  Base SHA: <code className="text-slate-300">{run.base_sha.slice(0, 12)}</code>
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-1">Trigger: {run.trigger}</div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleShare()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#243047] bg-[#0b0f17] text-xs font-medium text-slate-200 hover:border-sky-400/50 hover:text-white transition-colors"
              >
                {shareLabel ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
                {shareLabel ?? "Share Run"}
              </button>
            </div>

            {run.status === "VERIFYING" && (
              <form
                onSubmit={handleApprove}
                className="flex flex-wrap items-center gap-2 bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg"
              >
                <ShieldCheck className="h-4 w-4 text-amber-300" />
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="GitHub maintainer token"
                  className="px-2.5 py-1.5 rounded bg-[#0b0f17] border border-[#243047] text-xs"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded text-xs font-medium bg-amber-400 text-slate-950 hover:bg-amber-300"
                >
                  Approve Write Gate
                </button>
              </form>
            )}
          </div>

          {approveMsg && (
            <div className="px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-sm text-sky-200">
              {approveMsg}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 rounded-xl border border-[#243047] bg-[#111827]">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#93a4be] mb-4">
                Step Timeline
              </h2>
              <ol className="space-y-3">
                {steps.map((step) => (
                  <li
                    key={step.id}
                    className="p-3.5 rounded-lg border border-[#243047] bg-[#0b0f17]"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span className="font-mono text-xs font-medium">
                          #{step.seq} {step.kind}
                        </span>
                      </div>
                      {step.cost_tokens > 0 && (
                        <span className="text-xs text-[#93a4be]">
                          {step.cost_tokens.toLocaleString()} tokens
                        </span>
                      )}
                    </div>
                    {step.output && (
                      <pre className="mt-2 text-xs text-slate-300 overflow-x-auto bg-[#111827] p-2.5 rounded">
                        {JSON.stringify(step.output, null, 2)}
                      </pre>
                    )}
                  </li>
                ))}
              </ol>
            </div>

            <div className="space-y-6">
              <div className="p-5 rounded-xl border border-[#243047] bg-[#111827]">
                <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-[#93a4be] mb-3">
                  <Terminal className="h-4 w-4" />
                  Verify Command Output
                </div>
                <pre className="text-xs text-emerald-300 bg-[#0b0f17] border border-[#243047] rounded-lg p-4 overflow-x-auto whitespace-pre-wrap">
                  {verifyStep?.output
                    ? JSON.stringify(verifyStep.output, null, 2)
                    : "No verify step output recorded yet."}
                </pre>
              </div>

              <div className="p-5 rounded-xl border border-[#243047] bg-[#111827]">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-[#93a4be] mb-3">
                  Structured Pydantic Report &amp; Diff Summary
                </h2>
                <pre className="text-xs text-sky-200 bg-[#0b0f17] border border-[#243047] rounded-lg p-4 overflow-x-auto">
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
