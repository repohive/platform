"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { KeyRound, ShieldCheck, Box } from "lucide-react";
import { PublicHeader } from "@/components/PublicHeader";
import { BrandMark } from "@/components/BrandMark";
import { SITE_HOME_URL } from "@/lib/urls";
import { AuthBannerMesh } from "./AuthBannerMesh";

type Mode = "login" | "signup" | "forgot" | "reset";

const COPY: Record<Mode, { eyebrow: string; headline: string; subcopy: string }> = {
  login: {
    eyebrow: "Sign in",
    headline: "Welcome back to your autonomous repo fleet",
    subcopy: "Pick up where your Hive bots left off: review runs, approve changes, and keep every repository on policy.",
  },
  signup: {
    eyebrow: "Get started",
    headline: "Ship maintenance-free repositories in minutes",
    subcopy: "Connect GitHub, bring your own model key, and let sandboxed bots open pull requests that merge only when your policies allow.",
  },
  forgot: {
    eyebrow: "Account recovery",
    headline: "Recover access to your workspace",
    subcopy: "Request a reset link by email and get back to your repositories, runs, and approvals in a couple of minutes.",
  },
  reset: {
    eyebrow: "Account recovery",
    headline: "Set a new password for your workspace",
    subcopy: "Choose a strong password. For your security, every active session is signed out once it is updated.",
  },
};

function modeFor(pathname: string | null, adminHost: boolean): Mode {
  if (adminHost) return "login";
  if (pathname === "/signup") return "signup";
  if (pathname === "/forgot-password") return "forgot";
  if (pathname === "/reset-password") return "reset";
  return "login";
}

function BannerCopy({ mode, active, adminHost }: { mode: Mode; active: boolean; adminHost: boolean }) {
  const copy = COPY[mode];
  return (
    <div className="auth-copy" data-active={active ? "true" : "false"} aria-hidden={!active}>
      <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted">
        {adminHost ? "Operator console" : copy.eyebrow}
      </p>
      <p className="font-display text-4xl xl:text-5xl leading-[1.08] text-ink mt-4 max-w-lg">
        {adminHost ? "RepoHive operations, tenants, and audit in one console" : copy.headline}
      </p>
      <p className="text-sm xl:text-base leading-relaxed text-ink-soft mt-5 max-w-md">
        {adminHost
          ? "Authorized operators review tenants, runs, contacts, and the audit trail."
          : copy.subcopy}
      </p>
    </div>
  );
}

function TelemetryCard() {
  const rows = [
    { icon: KeyRound, title: "BYOK-only", detail: "Your model keys stay yours" },
    { icon: Box, title: "Sandboxed PRs", detail: "Every change runs in isolation" },
    { icon: ShieldCheck, title: "Policy-gated merges", detail: "Nothing merges without approval" },
  ];
  return (
    <div className="auth-telemetry rounded-xl border border-line bg-surface/90 backdrop-blur-sm shadow-sm">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="font-mono text-[11px] text-muted">hive / pipeline</span>
        <span className="flex items-center gap-1.5 font-mono text-[11px] text-ok">
          <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden="true" />
          ready
        </span>
      </div>
      <ul className="divide-y divide-line">
        {rows.map(({ icon: Icon, title, detail }) => (
          <li key={title} className="flex items-center gap-3 px-4 py-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-stone text-ink">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-ink">{title}</span>
              <span className="block text-xs text-muted">{detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AuthStage({ adminHost, children }: { adminHost: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const mode = modeFor(pathname, adminHost);
  // /login rests with the banner on the left; every other auth page puts the
  // form on the left and the banner on the right.
  const side = mode === "login" ? "login" : "signup";
  // Enable transitions only after the first paint so direct loads rest in place.
  const [ready, setReady] = useState(false);
  const [swapped, setSwapped] = useState(false);
  const previous = useRef(mode);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (previous.current !== mode) {
      previous.current = mode;
      setSwapped(true);
    }
  }, [mode]);

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <PublicHeader adminHost={adminHost} />
      <div
        className="auth-stage flex-1"
        data-mode={side}
        data-page={mode}
        data-ready={ready ? "true" : "false"}
        data-swapped={swapped ? "true" : "false"}
      >
        <aside className="auth-banner" aria-label="About RepoHive">
          <div className="auth-grid" aria-hidden="true" />
          <AuthBannerMesh />
          <div className="relative z-10 flex h-full flex-col justify-between gap-10 p-8 xl:p-12">
            <a href={adminHost ? "/" : SITE_HOME_URL} className="flex items-center gap-2.5 self-start group">
              <BrandMark className="w-8 h-8 transition-transform duration-200 group-hover:scale-105" />
              <span className="font-semibold tracking-tight text-ink text-base">RepoHive</span>
            </a>
            <div className="auth-copy-stack">
              <BannerCopy mode="login" active={mode === "login"} adminHost={adminHost} />
              {!adminHost && (["signup", "forgot", "reset"] as Mode[]).map((m) => (
                <BannerCopy key={m} mode={m} active={mode === m} adminHost={false} />
              ))}
            </div>
            <TelemetryCard />
          </div>
        </aside>
        <main id="main-content" tabIndex={-1} className="auth-forms">
          <div className="auth-form-inner">
            <div key={mode} className="auth-form-swap w-full flex justify-center">
              {children}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
