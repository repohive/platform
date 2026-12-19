"use client";

import { useState } from "react";
import {
  Check,
  FlaskConical,
  Lock,
  Sparkles,
  Wrench,
} from "lucide-react";
import { type PlanTier } from "@/lib/api";
import { PlanBadge, useEntitlements } from "@/components/FeatureGate";

const PLAN_CARDS: Array<{
  plan: PlanTier;
  price: string;
  tagline: string;
  highlights: string[];
}> = [
  {
    plan: "FREE",
    price: "$0",
    tagline: "For open-source & solo experiments",
    highlights: ["Up to 2 public repos", "Triage & Review agents", "60 sandbox mins / mo", "7-day log retention"],
  },
  {
    plan: "PRO",
    price: "$29/mo",
    tagline: "For active indie builders & private repos",
    highlights: ["Up to 10 private repos", "Fix, Bump Deps & Rebase", "BYOK LLM keys + Live SSE", "1-Click PR Rollback & Replay"],
  },
  {
    plan: "TEAM",
    price: "$99/mo",
    tagline: "For engineering teams needing governance",
    highlights: ["Unlimited repos + Plan & Build", "Human Approval Gates", "Global Emergency Kill Switch", "90-day Audit Trail + Beta Program"],
  },
  {
    plan: "ENTERPRISE",
    price: "Custom",
    tagline: "For regulated orgs & custom runners",
    highlights: ["Custom ECS / self-hosted runners", "365-day SIEM / CSV Audit Export", "SAML SSO & SCIM", "Custom concurrency & SLA"],
  },
];

export default function BillingBetaPage() {
  const { entitlements, loading, switchPlan, setBeta } = useEntitlements();
  const [busyPlan, setBusyPlan] = useState<PlanTier | null>(null);
  const [busyBeta, setBusyBeta] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleDevPlanSwitch(plan: PlanTier) {
    setBusyPlan(plan);
    setNotice(null);
    setError(null);
    try {
      await switchPlan(plan);
      setNotice(`Switched active workspace plan to ${plan}. All paywalls and entitlements updated immediately.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to switch plan");
    } finally {
      setBusyPlan(null);
    }
  }

  async function handleBetaToggle(key: string, nextEnabled: boolean) {
    setBusyBeta(key);
    setNotice(null);
    setError(null);
    try {
      await setBeta(key, nextEnabled);
      setNotice(`${nextEnabled ? "Enabled" : "Disabled"} beta access for ${key}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to toggle beta feature");
    } finally {
      setBusyBeta(null);
    }
  }

  const currentPlan = entitlements?.plan ?? "FREE";
  const features = entitlements?.feature_list ?? [];
  const betaFeatures = features.filter((f) => f.stage === "beta_opt_in");

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-[#52514c]">
            Plans, Entitlements & Early Access
          </p>
          <h1 className="font-display text-3xl text-[#141413] mt-1">
            Billing, Paywalls & Beta Program
          </h1>
          <p className="text-sm text-[#52514c] mt-1">
            Central server-enforced entitlements control every agent, rollback tool, and governance feature across your workspace.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-[#52514c]">Current plan:</span>
          <PlanBadge plan={currentPlan} />
        </div>
      </div>

      {/* Dev / Local Plan Switcher Bar */}
      {entitlements?.dev_plan_switch_enabled && (
        <div className="rounded-xl border border-[#181816] bg-[#181816] text-[#f7f5f0] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-[#c23e1b] text-white">
              <Wrench className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-[#d6d2c8]">
                Sandbox Plan Preview — Dev Mode
              </div>
              <p className="text-xs text-[#a8a49c] mt-0.5">
                Flip tiers instantly to test server-side HTTP 402 paywalls, beta eligibility, and unlocked controls locally.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(["FREE", "PRO", "TEAM", "ENTERPRISE"] as PlanTier[]).map((tier) => (
              <button
                key={tier}
                type="button"
                data-testid={`dev-plan-${tier}`}
                disabled={busyPlan !== null}
                onClick={() => handleDevPlanSwitch(tier)}
                className={`px-3 py-1.5 rounded-md font-mono text-xs transition-colors ${
                  currentPlan === tier
                    ? "bg-[#c23e1b] text-white font-semibold"
                    : "bg-[#2a2a26] text-[#d6d2c8] hover:bg-[#3a3a35]"
                }`}
              >
                {busyPlan === tier ? "..." : tier}
              </button>
            ))}
          </div>
        </div>
      )}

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

      {/* Plan Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {PLAN_CARDS.map((card) => {
          const isCurrent = currentPlan === card.plan;
          return (
            <div
              key={card.plan}
              className={`rounded-xl border p-5 flex flex-col justify-between gap-4 ${
                isCurrent
                  ? "border-[#141413] bg-white ring-1 ring-[#141413]"
                  : "border-[#ddd8cc] bg-white"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <PlanBadge plan={card.plan} />
                  {isCurrent && (
                    <span className="font-mono text-[10px] uppercase text-[#0f766e]">Active</span>
                  )}
                </div>
                <div className="font-display text-3xl text-[#141413] mt-3">{card.price}</div>
                <p className="text-xs text-[#52514c] mt-1">{card.tagline}</p>
                <ul className="mt-4 space-y-2">
                  {card.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2 text-xs text-[#141413]">
                      <Check className="h-3.5 w-3.5 text-[#0f766e] shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {entitlements?.dev_plan_switch_enabled && !isCurrent && (
                <button
                  type="button"
                  onClick={() => handleDevPlanSwitch(card.plan)}
                  className="w-full py-2 rounded-md border border-[#141413] text-xs font-medium text-[#141413] hover:bg-[#141413] hover:text-[#f7f5f0] transition-colors"
                >
                  Preview {card.plan}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Beta Program Early-Access Panel */}
      <div className="rounded-xl border border-[#ddd8cc] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#0f766e]/10 text-[#0f766e]">
              <FlaskConical className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-semibold text-base text-[#141413]">
                Beta & Early-Access Program
              </h2>
              <p className="text-xs text-[#52514c]">
                TEAM and ENTERPRISE workspaces can opt into upcoming RepoHive features before GA.
              </p>
            </div>
          </div>
          <span className="font-mono text-xs text-[#52514c]">
            {betaFeatures.filter((b) => b.beta_enabled).length} of {betaFeatures.length} enabled
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {betaFeatures.map((feat) => (
            <div
              key={feat.key}
              className="rounded-lg border border-[#ddd8cc] bg-[#faf8f4] p-4 flex items-start justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-[#141413]">{feat.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#0f766e]/10 text-[#0f766e] font-mono text-[10px] uppercase">
                    Beta
                  </span>
                </div>
                <p className="text-xs text-[#52514c] mt-1">{feat.description}</p>
                <p className="font-mono text-[11px] text-[#52514c] mt-1.5">{feat.key}</p>
              </div>
              {feat.beta_eligible ? (
                <button
                  type="button"
                  data-testid={`beta-toggle-${feat.key}`}
                  disabled={busyBeta === feat.key}
                  onClick={() => handleBetaToggle(feat.key, !feat.beta_enabled)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    feat.beta_enabled
                      ? "bg-[#0f766e] text-white hover:bg-[#0d635c]"
                      : "bg-white border border-[#141413] text-[#141413] hover:bg-[#141413] hover:text-[#f7f5f0]"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {busyBeta === feat.key
                    ? "..."
                    : feat.beta_enabled
                      ? "Enabled"
                      : "Enable Beta"}
                </button>
              ) : (
                <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#c6bfb0] bg-[#efece4] font-mono text-[11px] text-[#52514c]">
                  <Lock className="h-3 w-3" /> TEAM+
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Full Feature & Entitlements Matrix */}
      <div className="rounded-xl border border-[#ddd8cc] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#ddd8cc] flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-base text-[#141413]">
              Live Feature & Entitlements Matrix
            </h2>
            <p className="text-xs text-[#52514c]">
              Resolved dynamically from plan baseline, beta flags, self-hosted license, and per-tenant overrides.
            </p>
          </div>
          <span className="font-mono text-xs text-[#52514c]">
            {loading ? "Loading..." : `${features.filter((f) => f.allowed).length}/${features.length} unlocked`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#efece4] text-xs font-mono uppercase text-[#52514c] border-b border-[#ddd8cc]">
              <tr>
                <th className="px-4 py-3">Feature</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Min Plan</th>
                <th className="px-4 py-3">Access Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efece4]">
              {features.map((f) => (
                <tr key={f.key} className="hover:bg-[#faf8f4]">
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#141413]">{f.name}</div>
                    <div className="font-mono text-[11px] text-[#52514c]">{f.key}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs uppercase text-[#52514c]">
                    {f.category}
                  </td>
                  <td className="px-4 py-3">
                    <PlanBadge plan={f.min_plan} />
                  </td>
                  <td className="px-4 py-3">
                    {f.allowed ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0f766e]/10 text-[#0f766e] border border-[#0f766e]/30 font-mono text-[11px]">
                        <Check className="h-3 w-3" />
                        {f.source === "beta" ? "Beta Active" : "Unlocked"}
                      </span>
                    ) : f.beta_eligible ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-800 border border-amber-500/30 font-mono text-[11px]">
                        <FlaskConical className="h-3 w-3" />
                        Beta Eligible
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#efece4] text-[#52514c] border border-[#c6bfb0] font-mono text-[11px]">
                        <Lock className="h-3 w-3" />
                        Locked ({f.required_plan})
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
