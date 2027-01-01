"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowUpRight,
  FlaskConical,
  Lock,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  devSwitchPlan,
  fetchEntitlements,
  fetchKillSwitch,
  toggleBetaFeature,
  updateKillSwitch,
  type EntitlementsResponseDTO,
  type KillSwitchStateDTO,
  type PlanTier,
  type ResolvedFeatureDTO,
} from "@/lib/api";
import { triggerHaptic } from "@/lib/mobile-bridge";
import { Button } from "@repohive/ui-components";

interface EntitlementsContextValue {
  entitlements: EntitlementsResponseDTO | null;
  killSwitch: KillSwitchStateDTO | null;
  loading: boolean;
  refresh: () => Promise<void>;
  switchPlan: (plan: PlanTier) => Promise<void>;
  setBeta: (featureKey: string, enabled: boolean) => Promise<void>;
  toggleKillSwitch: (active: boolean, reason?: string) => Promise<void>;
  getFeature: (key: string) => ResolvedFeatureDTO | undefined;
}

const EntitlementsContext = createContext<EntitlementsContextValue>({
  entitlements: null,
  killSwitch: null,
  loading: true,
  refresh: async () => {},
  switchPlan: async () => {},
  setBeta: async () => {},
  toggleKillSwitch: async () => {},
  getFeature: () => undefined,
});

export function EntitlementsProvider({ children }: { children: React.ReactNode }) {
  const [entitlements, setEntitlements] = useState<EntitlementsResponseDTO | null>(null);
  const [killSwitch, setKillSwitch] = useState<KillSwitchStateDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [ent, ks] = await Promise.all([fetchEntitlements(), fetchKillSwitch()]);
      setEntitlements(ent);
      setKillSwitch(ks);
    } catch {
      // Keep previous state on transient network error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const switchPlan = useCallback(async (plan: PlanTier) => {
    const updated = await devSwitchPlan(plan);
    setEntitlements(updated);
  }, []);

  const setBeta = useCallback(
    async (featureKey: string, enabled: boolean) => {
      await toggleBetaFeature(featureKey, enabled);
      await refresh();
    },
    [refresh]
  );

  const toggleKillSwitch = useCallback(async (active: boolean, reason?: string) => {
    triggerHaptic("medium");
    try {
      const updated = await updateKillSwitch({ active, reason });
      setKillSwitch(updated);
      triggerHaptic(active ? "warning" : "success");
    } catch (err) {
      triggerHaptic("error");
      throw err;
    }
  }, []);

  const getFeature = useCallback(
    (key: string) => entitlements?.features?.[key],
    [entitlements]
  );

  return (
    <EntitlementsContext.Provider
      value={{
        entitlements,
        killSwitch,
        loading,
        refresh,
        switchPlan,
        setBeta,
        toggleKillSwitch,
        getFeature,
      }}
    >
      {children}
    </EntitlementsContext.Provider>
  );
}

export function useEntitlements() {
  return useContext(EntitlementsContext);
}

export function PlanBadge({ plan }: { plan: string }) {
  const p = plan.toUpperCase();
  const styles =
    p === "ENTERPRISE"
      ? "bg-contrast text-contrast-fg border-contrast"
      : p === "TEAM"
        ? "bg-accent/10 text-accent border-accent/30"
        : p === "PRO"
          ? "bg-ok/10 text-ok border-ok/30"
          : "bg-stone text-muted border-line-strong";
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded border font-mono text-[11px] uppercase tracking-wider ${styles}`}
    >
      {p}
    </span>
  );
}

export function FeatureGate({
  feature,
  title,
  description,
  compact = false,
  children,
}: {
  feature: string;
  title?: string;
  description?: string;
  compact?: boolean;
  children: React.ReactNode;
}) {
  const { entitlements, loading, setBeta } = useEntitlements();
  const [busy, setBusy] = useState(false);

  if (loading) {
    return (
      <div className="rounded-xl border border-line bg-surface p-6 animate-pulse">
        <div className="h-4 w-48 bg-stone rounded mb-3" />
        <div className="h-3 w-72 bg-stone rounded" />
      </div>
    );
  }

  const feat = entitlements?.features?.[feature];
  if (!feat || feat.allowed) {
    return <>{children}</>;
  }

  if (feat.beta_eligible && !feat.beta_enabled) {
    return (
      <div
        className={`rounded-xl border border-line-strong bg-surface ${compact ? "p-4" : "p-6"} space-y-3`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-ok/10 text-ok border border-ok/20">
              <FlaskConical className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-sm text-ink">
                  {title ?? feat.name}
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-ok/10 text-ok font-mono text-[10px] uppercase">
                  Beta Opt-In
                </span>
              </div>
              <p className="text-xs text-muted mt-1 max-w-xl">
                {description ?? feat.description}
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await setBeta(feature, true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {busy ? "Enabling..." : "Join Beta"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={`paywall-${feature}`}
      className={`rounded-xl border border-line-strong bg-surface ${compact ? "p-4" : "p-7"} relative overflow-hidden`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-lg bg-contrast text-contrast-fg shrink-0">
            <Lock className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-base text-ink">
                {title ?? feat.name}
              </h3>
              <PlanBadge plan={feat.required_plan} />
              <span className="font-mono text-[11px] text-muted">
                Current: {entitlements?.plan ?? "FREE"}
              </span>
            </div>
            <p className="text-sm text-muted mt-1.5 max-w-2xl leading-relaxed">
              {description ?? feat.description}
            </p>
            <p className="text-xs text-muted mt-2">
              Included on the <span className="font-medium text-ink">{feat.required_plan}</span> plan and higher.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            href={feat.upgrade_url || "/dashboard/billing"}
            className="rh-button rh-button-primary rh-gap-6"
          >
            Upgrade to {feat.required_plan}
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}

export function KillSwitchBanner() {
  const { killSwitch, toggleKillSwitch } = useEntitlements();
  const [busy, setBusy] = useState(false);

  if (!killSwitch?.active) return null;

  return (
    <div
      role="alert"
      className="bg-accent text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      <div className="flex items-center gap-2.5">
        <AlertOctagon className="h-4 w-4 shrink-0" />
        <span className="font-semibold">GLOBAL KILL SWITCH ACTIVE:</span>
        <span className="opacity-95">
          {killSwitch.reason || "All scheduled, webhook, and in-flight agent runs are halted."}
        </span>
      </div>
      <Button
        size="sm"
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await toggleKillSwitch(false);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Resuming..." : "Resume Workspace"}
      </Button>
    </div>
  );
}

export function useAgentEntitlement(agent: string): { allowed: boolean; requiredPlan: string; reason?: string } {
  const { entitlements } = useEntitlements();
  const agentsMap = (entitlements as { agents?: Record<string, { allowed: boolean; required_plan?: string; reason?: string }> } | null)?.agents;
  if (agentsMap && agentsMap[agent]) {
    return {
      allowed: agentsMap[agent].allowed,
      requiredPlan: (agentsMap[agent].required_plan || "TEAM").toUpperCase(),
      reason: agentsMap[agent].reason,
    };
  }
  if (agent === "plan" || agent === "build") {
    const feat = entitlements?.features?.["plan_and_build"];
    if (feat) {
      return {
        allowed: feat.allowed,
        requiredPlan: (feat.required_plan || "TEAM").toUpperCase(),
        reason: feat.description ?? "Plan & Build requires the Team plan or higher.",
      };
    }
  }
  return { allowed: true, requiredPlan: "FREE" };
}

export function KillSwitchSidebarControl() {
  const { entitlements, killSwitch, toggleKillSwitch } = useEntitlements();
  const [busy, setBusy] = useState(false);
  const allowed = entitlements?.features?.["ops.kill_switch"]?.allowed ?? false;
  const active = killSwitch?.active ?? false;

  if (!allowed) {
    return (
      <Link
        href="/dashboard/billing"
        className="rh-button rh-button-sm rh-justify-between mx-3 mb-2 flex min-h-[44px]"
      >
        <span className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-muted" />
          <span>Emergency Pause</span>
        </span>
        <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-stone border border-line-strong">
          TEAM
        </span>
      </Link>
    );
  }

  return (
    <div className="mx-3 mb-2 rounded-lg border border-line bg-paper p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 font-medium text-ink">
          <span
            className={`h-2 w-2 rounded-full ${active ? "bg-accent" : "bg-ok"}`}
            aria-hidden="true"
          />
          {active ? "Bots halted" : "Bots running"}
        </span>
        <span className="font-mono text-[10px] uppercase text-muted">
          {active ? "PAUSED" : "LIVE"}
        </span>
      </div>
      <Button
        variant={active ? "primary" : "secondary"}
        size="sm"
        className="w-full min-h-[44px] justify-center"
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await toggleKillSwitch(
              !active,
              !active ? "Workspace bots paused from dashboard controls" : undefined
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <AlertOctagon className="h-4 w-4" />
        <span>{busy ? "Updating..." : active ? "Resume bots" : "Pause all bots"}</span>
      </Button>
    </div>
  );
}
