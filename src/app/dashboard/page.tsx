"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Circle, Wand2 } from "lucide-react";
import { fetchRepos, fetchRuns, fetchSetupStatus, type SetupStatusDTO } from "@/lib/api";
import type { AgentRun, Repository } from "@/lib/demo-data";
import { useAuth } from "@/lib/auth";

export default function DashboardOverviewPage() {
  const { session } = useAuth();
  const [setup, setSetup] = useState<SetupStatusDTO | null>(session?.onboarding ?? null);
  const [repos, setRepos] = useState<Repository[]>([]);
  const [runs, setRuns] = useState<AgentRun[]>([]);

  useEffect(() => {
    void fetchSetupStatus().then(setSetup).catch(() => undefined);
    void fetchRepos().then((r) => setRepos(r.data));
    void fetchRuns().then((r) => setRuns(r.data));
  }, []);

  const steps = setup?.steps.filter((step) => ["github", "llm", "repos"].includes(step.key)) ?? [];
  const doneCount = steps.filter((step) => step.done).length;

  return (
    <div className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="font-mono text-xs text-muted">
            Workspace · {session?.tenant?.slug} ({session?.tenant?.plan})
          </p>
          <h1 className="font-display text-4xl text-ink mt-1">
            Control Plane Overview
          </h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {!setup?.completed && <Link
            href="/dashboard/setup"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors"
          >
            <Wand2 className="h-4 w-4" />
            Guided Setup Wizard
          </Link>}
          <Link
            href="/dashboard/settings"
            className="px-4 py-2 rounded-md border border-ink text-sm font-medium text-ink hover:bg-contrast hover:text-contrast-fg transition-colors"
          >
            Settings
          </Link>
        </div>
      </header>

      {/* Onboarding Banner */}
      {setup && !setup.completed && (
        <section className="rounded-xl border border-panel bg-panel text-panel-fg p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-mono text-xs text-panel-muted">
                Onboarding · {doneCount} of {steps.length} steps complete
              </div>
              <h2 className="font-display text-3xl">Finish activating your maintenance bots</h2>
            </div>
            <Link
              href="/dashboard/setup"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-accent text-white text-sm font-medium hover:bg-accent-hover self-start"
            >
              Continue setup
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {steps.map((step) => (
              <div
                key={step.key}
                className="rounded-lg border border-panel-line bg-panel-raised p-3.5 space-y-1"
              >
                <div className="flex items-center gap-2 text-xs font-medium">
                  {step.done ? (
                    <CheckCircle2 className="h-4 w-4 text-ok-bright shrink-0" />
                  ) : (
                    <Circle className="h-4 w-4 text-panel-faint shrink-0" />
                  )}
                  <span>{step.label}</span>
                </div>
                <p className="text-xs text-panel-muted leading-snug">{step.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-line bg-surface p-5">
          <div className="text-xs text-muted">Active Repositories</div>
          <div className="font-display text-4xl text-ink mt-1">
            {setup?.repos_activated ?? repos.filter((r) => r.enabled).length}
          </div>
          <div className="font-mono text-xs text-muted mt-1">
            of {setup?.repos_total ?? repos.length} connected
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface p-5">
          <div className="text-xs text-muted">Recent Agent Runs</div>
          <div className="font-display text-4xl text-ink mt-1">{runs.length}</div>
          <div className="font-mono text-xs text-ok mt-1">
            {runs.filter((r) => r.status === "DONE").length} succeeded
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface p-5">
          <div className="text-xs text-muted">LLM Routing</div>
          <div className="font-display text-4xl text-ink mt-1 uppercase">
            BYOK
          </div>
          <div className="font-mono text-xs text-muted mt-1">
            {setup?.llm_configured ? "Keys verified" : "Needs configuration"}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface p-5">
          <div className="text-xs text-muted">Self-Dogfooding</div>
          <div className="font-display text-4xl text-ink mt-1">
            {setup?.self_dogfood_active ? "Active" : "Off"}
          </div>
          <div className="font-mono text-xs text-muted mt-1 truncate">
            {setup?.self_dogfood_repo || "Enable in Setup Wizard"}
          </div>
        </div>
      </section>

      {/* Recent Runs */}
      <section className="rounded-xl border border-line bg-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-stone flex items-center justify-between">
          <h2 className="font-semibold text-sm text-ink">Recent Agent Activity</h2>
          <Link href="/dashboard/runs" className="text-xs font-medium text-accent hover:underline">
            View all runs →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-stone bg-paper text-xs text-muted">
                <th className="py-3 px-5 font-medium">Agent</th>
                <th className="py-3 px-5 font-medium">Trigger</th>
                <th className="py-3 px-5 font-medium">Base SHA</th>
                <th className="py-3 px-5 font-medium">Status</th>
                <th className="py-3 px-5 font-medium text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone">
              {runs.slice(0, 6).map((run) => (
                <tr key={run.id} className="hover:bg-paper/60">
                  <td className="py-3.5 px-5 font-mono text-xs font-medium">{run.agent}</td>
                  <td className="py-3.5 px-5 text-muted">{run.trigger}</td>
                  <td className="py-3.5 px-5 font-mono text-xs text-muted">
                    {run.base_sha.slice(0, 8)}
                  </td>
                  <td className="py-3.5 px-5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded font-mono text-xs ${
                        run.status === "DONE"
                          ? "bg-ok/10 text-ok"
                          : run.status === "FAILED"
                            ? "bg-accent/10 text-accent"
                            : "bg-stone text-muted"
                      }`}
                    >
                      {run.status}
                    </span>
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <Link
                      href={`/dashboard/runs/${run.id}`}
                      className="text-xs font-medium text-ink hover:text-accent"
                    >
                      Details →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
