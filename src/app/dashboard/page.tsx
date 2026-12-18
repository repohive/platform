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

  const doneCount = setup ? setup.steps.filter((s) => s.done).length : 0;
  const totalSteps = setup ? setup.steps.length : 4;

  return (
    <div className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#ddd8cc] pb-6">
        <div>
          <p className="font-mono text-xs text-[#52514c]">
            Workspace · {session?.tenant?.slug} ({session?.tenant?.plan})
          </p>
          <h1 className="font-display text-4xl text-[#141413] mt-1">
            Control Plane Overview
          </h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/dashboard/setup"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315] transition-colors"
          >
            <Wand2 className="h-4 w-4" />
            Guided Setup Wizard
          </Link>
          <Link
            href="/dashboard/settings"
            className="px-4 py-2 rounded-md border border-[#141413] text-sm font-medium text-[#141413] hover:bg-[#141413] hover:text-[#f7f5f0] transition-colors"
          >
            Settings
          </Link>
        </div>
      </header>

      {/* Onboarding Banner */}
      {setup && !setup.completed && (
        <section className="rounded-xl border border-[#181816] bg-[#181816] text-[#f7f5f0] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-mono text-xs text-[#b8b3a6]">
                Onboarding · {doneCount} of {totalSteps} steps complete
              </div>
              <h2 className="font-display text-3xl">Finish activating your maintenance bots</h2>
            </div>
            <Link
              href="/dashboard/setup"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315] self-start"
            >
              Continue setup
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {setup.steps.map((step) => (
              <div
                key={step.key}
                className="rounded-lg border border-[#32322d] bg-[#22221f] p-3.5 space-y-1"
              >
                <div className="flex items-center gap-2 text-xs font-medium">
                  {step.done ? (
                    <CheckCircle2 className="h-4 w-4 text-[#5eead4] shrink-0" />
                  ) : (
                    <Circle className="h-4 w-4 text-[#8f8a7d] shrink-0" />
                  )}
                  <span>{step.label}</span>
                </div>
                <p className="text-xs text-[#b8b3a6] leading-snug">{step.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-5">
          <div className="text-xs text-[#52514c]">Active Repositories</div>
          <div className="font-display text-4xl text-[#141413] mt-1">
            {setup?.repos_activated ?? repos.filter((r) => r.enabled).length}
          </div>
          <div className="font-mono text-xs text-[#52514c] mt-1">
            of {setup?.repos_total ?? repos.length} connected
          </div>
        </div>
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-5">
          <div className="text-xs text-[#52514c]">Recent Agent Runs</div>
          <div className="font-display text-4xl text-[#141413] mt-1">{runs.length}</div>
          <div className="font-mono text-xs text-[#0f766e] mt-1">
            {runs.filter((r) => r.status === "DONE").length} succeeded
          </div>
        </div>
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-5">
          <div className="text-xs text-[#52514c]">LLM Routing</div>
          <div className="font-display text-4xl text-[#141413] mt-1 uppercase">
            {setup?.llm_mode ?? "byok"}
          </div>
          <div className="font-mono text-xs text-[#52514c] mt-1">
            {setup?.llm_configured ? "Keys verified" : "Needs configuration"}
          </div>
        </div>
        <div className="rounded-xl border border-[#ddd8cc] bg-white p-5">
          <div className="text-xs text-[#52514c]">Self-Dogfooding</div>
          <div className="font-display text-4xl text-[#141413] mt-1">
            {setup?.self_dogfood_active ? "Active" : "Off"}
          </div>
          <div className="font-mono text-xs text-[#52514c] mt-1 truncate">
            {setup?.self_dogfood_repo || "Enable in Setup Wizard"}
          </div>
        </div>
      </section>

      {/* Recent Runs */}
      <section className="rounded-xl border border-[#ddd8cc] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#efece4] flex items-center justify-between">
          <h2 className="font-semibold text-sm text-[#141413]">Recent Agent Activity</h2>
          <Link href="/dashboard/runs" className="text-xs font-medium text-[#c23e1b] hover:underline">
            View all runs →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#efece4] bg-[#f7f5f0] text-xs text-[#52514c]">
                <th className="py-3 px-5 font-medium">Agent</th>
                <th className="py-3 px-5 font-medium">Trigger</th>
                <th className="py-3 px-5 font-medium">Base SHA</th>
                <th className="py-3 px-5 font-medium">Status</th>
                <th className="py-3 px-5 font-medium text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efece4]">
              {runs.slice(0, 6).map((run) => (
                <tr key={run.id} className="hover:bg-[#f7f5f0]/60">
                  <td className="py-3.5 px-5 font-mono text-xs font-medium">{run.agent}</td>
                  <td className="py-3.5 px-5 text-[#52514c]">{run.trigger}</td>
                  <td className="py-3.5 px-5 font-mono text-xs text-[#52514c]">
                    {run.base_sha.slice(0, 8)}
                  </td>
                  <td className="py-3.5 px-5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded font-mono text-xs ${
                        run.status === "DONE"
                          ? "bg-[#0f766e]/10 text-[#0f766e]"
                          : run.status === "FAILED"
                            ? "bg-[#c23e1b]/10 text-[#c23e1b]"
                            : "bg-[#efece4] text-[#52514c]"
                      }`}
                    >
                      {run.status}
                    </span>
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <Link
                      href={`/dashboard/runs/${run.id}`}
                      className="text-xs font-medium text-[#141413] hover:text-[#c23e1b]"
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
