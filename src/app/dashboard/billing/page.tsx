"use client";
import { useToastState } from "@/components/ToastScope";

import { useEffect, useState } from "react";
import {
  Check,
  FlaskConical,
  Lock,
  Sparkles,
  Wrench,
} from "lucide-react";
import { openBillingPortal, startCheckout, type PlanTier } from "@/lib/api";
import {
  PLAN_HINT_LABELS,
  billingErrorMessage,
  billingRedirectOutcome,
  parsePlanHint,
  type PlanHint,
} from "@/lib/billing-plan";
import { PlanBadge, useEntitlements } from "@/components/FeatureGate";
import { notifyExternalFlowComplete, openExternalFlowTab, subscribeExternalFlowComplete } from "@/lib/external-flow";
import { subscribeWorkspaceResume } from "@/lib/workspace-resume";
import { Button } from "@repohive/ui-components";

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
    highlights: ["Up to 2 public repos", "1 concurrent run", "60 sandbox mins / mo", "Triage, Fix & Review bots", "Bring your own LLM key", "7-day log retention"],
  },
  {
    plan: "PRO",
    price: "$29/mo",
    tagline: "For active indie builders & private repos",
    highlights: ["Up to 10 repos, private & public", "3 concurrent runs", "600 sandbox mins / mo", "Triage, Fix, Review, Rebase & Bump Deps", "Bring your own LLM key + Live SSE", "1-Click PR Rollback & Replay"],
  },
  {
    plan: "TEAM",
    price: "$99/mo",
    tagline: "For engineering teams needing governance",
    highlights: ["Up to 9,999 active repos, private & public", "10 concurrent runs", "3,000 sandbox mins / mo", "All 7 bots, including Plan & Build", "Team governance: Human Approval Gates & Kill Switch", "90-day Audit Trail + Beta Program", "Bring your own LLM key"],
  },
  {
    plan: "ENTERPRISE",
    price: "Custom",
    tagline: "For regulated orgs & custom runners",
    highlights: ["Up to 99,999 active repos, private & public", "50 concurrent runs", "20,000 sandbox mins / mo", "All 7 bots", "Custom ECS / self-hosted runners (beta)", "365-day SIEM / CSV Audit Export", "Bring your own LLM key"],
  },
];

export default function BillingBetaPage() {
  const { entitlements, loading, refresh: refreshEntitlements, switchPlan, setBeta } = useEntitlements();
  const [waitingStripe, setWaitingStripe] = useState(false);
  const [canCloseTab, setCanCloseTab] = useState(false);
  const [busyPlan, setBusyPlan] = useState<PlanTier | null>(null);
  const [busyBeta, setBusyBeta] = useState<string | null>(null);
  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");
  const [requestedPlan, setRequestedPlan] = useState<PlanHint | null>(null);
  const [checkoutResult, setCheckoutResult] = useState<string | null>(null);
  const [billingBusy, setBillingBusy] = useState<PlanTier | "PORTAL" | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setRequestedPlan(parsePlanHint(params.get("plan")));
    const checkout = params.get("checkout");
    if (checkout === "success") {
      setCheckoutResult("success");
      notifyExternalFlowComplete("stripe-checkout");
      if (window.opener) setCanCloseTab(true);
    } else if (checkout === "cancel" || checkout === "cancelled") {
      setCheckoutResult("cancel");
    }
    const unsub = subscribeExternalFlowComplete((ev) => {
      if (ev.kind === "stripe-checkout" || ev.kind === "stripe-portal") {
        setWaitingStripe(false);
        void refreshEntitlements();
      }
    });
    const resume = subscribeWorkspaceResume(() => {
      if (waitingStripe) {
        setWaitingStripe(false);
        void refreshEntitlements();
      }
    }, { minIntervalMs: 2_000 });
    return () => {
      unsub();
      resume.unsubscribe();
    };
  }, [refreshEntitlements, waitingStripe]);

  function finishBilling(result: { url: string | null; self_hosted: boolean }, action: "checkout" | "portal") {
    const outcome = billingRedirectOutcome(result, action);
    if (outcome.kind === "redirect") {
      if (openExternalFlowTab(outcome.url)) {
        setWaitingStripe(true);
      } else {
        window.location.assign(outcome.url);
      }
      return;
    }
    if (outcome.kind === "notice") setNotice(outcome.message);
    else setError(outcome.message);
  }

  async function handleCheckout(plan: "PRO" | "TEAM") {
    setBillingBusy(plan);
    setNotice(null);
    setError(null);
    try {
      finishBilling(await startCheckout(plan), "checkout");
    } catch (err) {
      setError(billingErrorMessage(err, "checkout"));
    } finally {
      setBillingBusy(null);
    }
  }

  async function handlePortal() {
    setBillingBusy("PORTAL");
    setNotice(null);
    setError(null);
    try {
      finishBilling(await openBillingPortal(), "portal");
    } catch (err) {
      setError(billingErrorMessage(err, "portal"));
    } finally {
      setBillingBusy(null);
    }
  }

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
  const selfHosted = entitlements?.self_hosted ?? false;
  const planRank: Record<PlanTier, number> = { FREE: 0, PRO: 1, TEAM: 2, ENTERPRISE: 3 };

  return (
    <div className="space-y-7">
      {canCloseTab && (
        <div role="status" className="rounded-xl border border-ok/40 bg-ok/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink">
          <span><strong>Done!</strong> Your billing update is complete. You can close this tab and return to RepoHive.</span>
          <Button variant="secondary" size="sm" className="min-h-[44px]" type="button" onClick={() => window.close()}>
            Close tab
          </Button>
        </div>
      )}
      {waitingStripe && (
        <div role="status" className="rounded-xl border border-line-strong bg-stone px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink">
          <span>Waiting for Stripe in the new tab. This page will refresh automatically once you return.</span>
          <Button variant="secondary" size="sm" className="min-h-[44px]" type="button" onClick={() => { setWaitingStripe(false); void refreshEntitlements(); }}>
            Refresh plan
          </Button>
        </div>
      )}
      <div className="rh-display-flex-row rh-flex-wrap rh-items-end rh-justify-between rh-gap-16">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-muted">
            {selfHosted ? "License, Entitlements & Early Access" : "Plans, Entitlements & Early Access"}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl text-ink mt-1">
            {selfHosted ? "Self-Hosted (MIT)" : "Plans & Billing"}
          </h1>
          <p className="text-sm text-muted mt-1">
            {selfHosted
              ? "This installation runs under the MIT self-hosted license. Manage beta opt-ins and review which features are unlocked below."
              : "Central server-enforced entitlements control every agent, rollback tool, and governance feature across your workspace."}
          </p>
        </div>
        <div className="rh-display-flex-row rh-items-center rh-gap-8">
          {selfHosted ? (
            <span className="inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider bg-ok/10 text-ok border border-ok/30">
              Self-Hosted (MIT)
            </span>
          ) : (
            <>
              <span className="text-xs font-mono text-muted">Current plan:</span>
              <PlanBadge plan={currentPlan} />
            </>
          )}
        </div>
      </div>

      {checkoutResult === "success" && !selfHosted && (
        <div role="status" className="rounded-xl border border-ok/30 bg-ok/10 p-4 text-sm text-ink">
          Payment received. Stripe confirms the subscription by webhook, so your new plan appears here within a minute. Refresh if it has not updated yet.
        </div>
      )}

      {selfHosted && !loading && (
        <div role="status" className="rounded-xl border border-ok/30 bg-ok/10 p-5 space-y-3" data-testid="billing-self-hosted">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-semibold text-base text-ink">Self-Hosted (MIT) license active</h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface text-ok border border-ok/30 font-mono text-[11px]">
              <Check className="h-3 w-3" /> All GA features unlocked
            </span>
          </div>
          <p className="text-sm text-ink">
            Stripe billing is disabled on this installation. Cloud plan limits do not apply, and every generally available feature is available to this workspace.
          </p>
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div className="p-3 rounded-lg bg-surface border border-line">
              <dt className="text-xs text-muted">License</dt>
              <dd className="font-mono text-sm font-medium mt-1">MIT · Self-Hosted</dd>
            </div>
            <div className="p-3 rounded-lg bg-surface border border-line">
              <dt className="text-xs text-muted">Plan limits</dt>
              <dd className="font-mono text-sm font-medium mt-1">None</dd>
            </div>
            <div className="p-3 rounded-lg bg-surface border border-line">
              <dt className="text-xs text-muted">Billing</dt>
              <dd className="font-mono text-sm font-medium mt-1">Not applicable</dd>
            </div>
          </dl>
        </div>
      )}

      {requestedPlan && !selfHosted && (
        <div className="rounded-xl border border-ink bg-surface p-4 flex flex-wrap items-center justify-between gap-4" data-testid="billing-requested-plan">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-muted">Selected from pricing</div>
            <p className="text-sm text-ink mt-0.5">
              You chose <span className="font-semibold">{PLAN_HINT_LABELS[requestedPlan]}</span>.
              {planRank[currentPlan] >= planRank[requestedPlan]
                ? " Your workspace already includes this plan."
                : requestedPlan === "ENTERPRISE"
                  ? " Enterprise is arranged with the RepoHive team."
                  : " New workspaces start on Cloud Free; upgrade below with Stripe Checkout."}
            </p>
          </div>
          {(requestedPlan === "PRO" || requestedPlan === "TEAM") && planRank[currentPlan] < planRank[requestedPlan] && (
            <Button
              variant="primary"
              type="button"
              data-testid={`requested-upgrade-${requestedPlan}`}
              disabled={billingBusy !== null || loading}
              onClick={() => handleCheckout(requestedPlan)}
            >
              {billingBusy === requestedPlan ? "Opening Stripe..." : `Upgrade to ${requestedPlan}`}
            </Button>
          )}
        </div>
      )}

      {/* Dev / Local Plan Switcher Bar */}
      {entitlements?.dev_plan_switch_enabled && !selfHosted && (
        <div className="rounded-xl border border-panel bg-panel text-panel-fg p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="rh-display-flex-row rh-items-center rh-gap-12">
            <div className="p-2 rounded-lg bg-accent text-white">
              <Wrench className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-panel-muted">
                Sandbox Plan Preview — Dev Mode
              </div>
              <p className="text-xs text-panel-faint mt-0.5">
                Flip tiers instantly to test server-side HTTP 402 paywalls, beta eligibility, and unlocked controls locally.
              </p>
            </div>
          </div>
          <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-gap-6">
            {(["FREE", "PRO", "TEAM", "ENTERPRISE"] as PlanTier[]).map((tier) => (
              <Button
                variant={currentPlan === tier ? "primary" : "default"}
                size="sm"
                className="font-mono"
                key={tier}
                type="button"
                data-testid={`dev-plan-${tier}`}
                disabled={busyPlan !== null}
                onClick={() => handleDevPlanSwitch(tier)}
              >
                {busyPlan === tier ? "..." : tier}
              </Button>
            ))}
          </div>
        </div>
      )}

      {/* Plan Comparison Cards (Cloud only) */}
      {!selfHosted && !loading && (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {PLAN_CARDS.map((card) => {
          const isCurrent = currentPlan === card.plan;
          const isRequested = !isCurrent && requestedPlan === card.plan;
          return (
            <div
              key={card.plan}
              data-requested={isRequested ? "true" : undefined}
              className={`rounded-xl border p-5 flex flex-col justify-between gap-4 ${
                isCurrent
                  ? "border-ink bg-surface ring-1 ring-ink"
                  : isRequested
                    ? "border-accent bg-surface ring-2 ring-accent"
                    : "border-line bg-surface"
              }`}
            >
              <div>
                <div className="rh-display-flex-row rh-items-center rh-justify-between">
                  <PlanBadge plan={card.plan} />
                  {isCurrent && (
                    <span className="font-mono text-[10px] uppercase text-ok">Active</span>
                  )}
                  {isRequested && (
                    <span className="font-mono text-[10px] uppercase text-accent">Selected</span>
                  )}
                </div>
                <div className="font-display text-3xl text-ink mt-3">{card.price}</div>
                <p className="text-xs text-muted mt-1">{card.tagline}</p>
                <ul className="mt-4 space-y-2">
                  {card.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2 text-xs text-ink">
                      <Check className="h-3.5 w-3.5 text-ok shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                {!selfHosted && !loading && (card.plan === "PRO" || card.plan === "TEAM") && planRank[card.plan] > planRank[currentPlan] && (
                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full"
                    type="button"
                    data-testid={`checkout-${card.plan}`}
                    disabled={billingBusy !== null}
                    onClick={() => handleCheckout(card.plan as "PRO" | "TEAM")}
                  >
                    {billingBusy === card.plan ? "Opening Stripe..." : `Upgrade to ${card.plan}`}
                  </Button>
                )}
                {!selfHosted && !loading && isCurrent && currentPlan !== "FREE" && (
                  <Button
                    size="sm"
                    className="w-full"
                    type="button"
                    data-testid="billing-portal"
                    disabled={billingBusy !== null}
                    onClick={handlePortal}
                  >
                    {billingBusy === "PORTAL" ? "Opening Stripe..." : "Manage subscription"}
                  </Button>
                )}
                {!selfHosted && card.plan === "ENTERPRISE" && !isCurrent && (
                  <a href="https://repohive.stashdev.com/contact" className="rh-button rh-button-sm w-full">
                    Contact for Enterprise
                  </a>
                )}
                {entitlements?.dev_plan_switch_enabled && !isCurrent && (
                  <Button
                    size="sm"
                    className="w-full"
                    type="button"
                    onClick={() => handleDevPlanSwitch(card.plan)}
                  >
                    Preview {card.plan}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Beta Program Early-Access Panel */}
      <div className="rounded-xl border border-line bg-surface p-5 space-y-4">
        <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-justify-between rh-gap-12">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-ok/10 text-ok">
              <FlaskConical className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-semibold text-base text-ink">
                Beta & Early-Access Program
              </h2>
              <p className="text-xs text-muted">
                {selfHosted
                  ? "Opt into upcoming RepoHive features before they are generally available."
                  : "TEAM and ENTERPRISE workspaces can opt into upcoming RepoHive features before GA."}
              </p>
            </div>
          </div>
          <span className="font-mono text-xs text-muted">
            {betaFeatures.filter((b) => b.beta_enabled).length} of {betaFeatures.length} enabled
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {betaFeatures.map((feat) => (
            <div
              key={feat.key}
              className="rounded-lg border border-line bg-surface p-4 flex items-start justify-between gap-4"
            >
              <div>
                <div className="rh-display-flex-row rh-items-center rh-gap-8">
                  <span className="font-semibold text-sm text-ink">{feat.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-ok/10 text-ok font-mono text-[10px] uppercase">
                    Beta
                  </span>
                </div>
                <p className="text-xs text-muted mt-1">{feat.description}</p>
                <p className="font-mono text-[11px] text-muted mt-1.5">{feat.key}</p>
              </div>
              {feat.beta_eligible ? (
                <Button
                  variant={feat.beta_enabled ? "primary" : "default"}
                  size="sm"
                  className="shrink-0"
                  type="button"
                  data-testid={`beta-toggle-${feat.key}`}
                  disabled={busyBeta === feat.key}
                  onClick={() => handleBetaToggle(feat.key, !feat.beta_enabled)}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {busyBeta === feat.key
                    ? "..."
                    : feat.beta_enabled
                      ? "Enabled"
                      : "Enable Beta"}
                </Button>
              ) : (
                <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-line-strong bg-stone font-mono text-[11px] text-muted">
                  <Lock className="h-3 w-3" /> TEAM+
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Full Feature & Entitlements Matrix */}
      <div className="rh-card rh-overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-base text-ink">
              Live Feature & Entitlements Matrix
            </h2>
            <p className="text-xs text-muted">
              Resolved dynamically from plan baseline, beta flags, self-hosted license, and per-tenant overrides.
            </p>
          </div>
          <span className="font-mono text-xs text-muted">
            {loading ? "Loading..." : `${features.filter((f) => f.allowed).length}/${features.length} unlocked`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-stone text-xs font-mono uppercase text-muted border-b border-line">
              <tr>
                <th className="px-4 py-3">Feature</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Min Plan</th>
                <th className="px-4 py-3">Access Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone">
              {features.map((f) => (
                <tr key={f.key} className="hover:bg-surface">
                  <td className="px-4 py-3">
                    <div className="font-medium text-ink">{f.name}</div>
                    <div className="font-mono text-[11px] text-muted">{f.key}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs uppercase text-muted">
                    {f.category}
                  </td>
                  <td className="px-4 py-3">
                    <PlanBadge plan={f.min_plan} />
                  </td>
                  <td className="px-4 py-3">
                    {f.allowed ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-ok/10 text-ok border border-ok/30 font-mono text-[11px]">
                        <Check className="h-3 w-3" />
                        {f.source === "beta" ? "Beta Active" : "Unlocked"}
                      </span>
                    ) : f.beta_eligible ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-warn/10 text-warn border border-warn/30 font-mono text-[11px]">
                        <FlaskConical className="h-3 w-3" />
                        Beta Eligible
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-stone text-muted border border-line-strong font-mono text-[11px]">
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
