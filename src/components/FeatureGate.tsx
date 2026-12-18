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
      ? "bg-[#181816] text-[#f7f5f0] border-[#181816]"
      : p === "TEAM"
        ? "bg-[#c23e1b]/10 text-[#c23e1b] border-[#c23e1b]/30"
        : p === "PRO"
          ? "bg-[#0f766e]/10 text-[#0f766e] border-[#0f766e]/30"
          : "bg-[#efece4] text-[#52514c] border-[#c6bfb0]";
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
      <div className="rounded-xl border border-[#ddd8cc] bg-white p-6 animate-pulse">
        <div className="h-4 w-48 bg-[#efece4] rounded mb-3" />
        <div className="h-3 w-72 bg-[#efece4] rounded" />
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
        className={`rounded-xl border border-[#c6bfb0] bg-white ${compact ? "p-4" : "p-6"} space-y-3`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-[#0f766e]/10 text-[#0f766e] border border-[#0f766e]/20">
              <FlaskConical className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-sm text-[#141413]">
                  {title ?? feat.name}
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-[#0f766e]/10 text-[#0f766e] font-mono text-[10px] uppercase">
                  Beta Opt-In
                </span>
              </div>
              <p className="text-xs text-[#52514c] mt-1 max-w-xl">
                {description ?? feat.description}
              </p>
            </div>
          </div>
          <button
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0f766e] text-white text-xs font-medium hover:bg-[#0d635c] disabled:opacity-50 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {busy ? "Enabling..." : "Join Beta"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={`paywall-${feature}`}
      className={`rounded-xl border border-[#c6bfb0] bg-[#faf8f4] ${compact ? "p-4" : "p-7"} relative overflow-hidden`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-lg bg-[#181816] text-[#f7f5f0] shrink-0">
            <Lock className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-base text-[#141413]">
                {title ?? feat.name}
              </h3>
              <PlanBadge plan={feat.required_plan} />
              <span className="font-mono text-[11px] text-[#52514c]">
                Current: {entitlements?.plan ?? "FREE"}
              </span>
            </div>
            <p className="text-sm text-[#52514c] mt-1.5 max-w-2xl leading-relaxed">
              {description ?? feat.description}
            </p>
            <p className="text-xs font-mono text-[#52514c] mt-2">
              Feature key: <span className="text-[#141413]">{feat.key}</span> · Enforced server-side via HTTP 402
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            href={feat.upgrade_url || "/dashboard/billing"}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315] transition-colors"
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
      className="bg-[#c23e1b] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      <div className="flex items-center gap-2.5">
        <AlertOctagon className="h-4 w-4 shrink-0" />
        <span className="font-semibold">GLOBAL KILL SWITCH ACTIVE:</span>
        <span className="opacity-95">
          {killSwitch.reason || "All scheduled, webhook, and in-flight agent runs are halted."}
        </span>
      </div>
      <button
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
        className="px-3 py-1 rounded bg-white text-[#141413] text-xs font-semibold hover:bg-[#f7f5f0] disabled:opacity-50"
      >
        {busy ? "Resuming..." : "Resume Workspace"}
      </button>
    </div>
  );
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
        className="mx-3 mb-2 flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-[#ddd8cc] bg-[#f7f5f0] text-xs text-[#52514c] hover:border-[#141413] transition-colors"
      >
        <span className="flex items-center gap-2">
          <ShieldAlert className="h-3.5 w-3.5 text-[#52514c]" />
          <span>Kill Switch</span>
        </span>
        <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-[#efece4] border border-[#c6bfb0]">
          TEAM
        </span>
      </Link>
    );
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await toggleKillSwitch(
            !active,
            !active ? "Emergency halt engaged from dashboard control bar" : undefined
          );
        } finally {
          setBusy(false);
        }
      }}
      className={`mx-3 mb-2 flex items-center justify-between gap-2 px-3 py-2 rounded-md border text-xs font-medium transition-colors ${
        active
          ? "bg-[#c23e1b] text-white border-[#a63315] hover:bg-[#a63315]"
          : "bg-[#181816] text-[#f7f5f0] border-[#181816] hover:bg-[#2c2c28]"
      }`}
    >
      <span className="flex items-center gap-2">
        <AlertOctagon className="h-3.5 w-3.5" />
        <span>{active ? "Kill Switch: HALTED" : "Emergency Kill Switch"}</span>
      </span>
      <span className="font-mono text-[10px] uppercase opacity-80">
        {busy ? "..." : active ? "ON" : "ARMED"}
      </span>
    </button>
  );
}
