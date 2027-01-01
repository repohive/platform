"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  CheckSquare,
  Clock,
  CreditCard,
  FolderGit2,
  KanbanSquare,
  LayoutDashboard,
  Lock,
  LogOut,
  MailWarning,
  Menu,
  RotateCcw,
  ScrollText,
  Settings,
  Shield,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { AuthGuard, useAuth } from "@/lib/auth";
import { BrandMark } from "@/components/BrandMark";
import { ToastScope } from "@/components/ToastScope";
import { ThemeToggle } from "@/components/ThemeToggle";
import { adminConsoleUrl, isSuperAdmin } from "@/lib/host";
import { SetupStatusNav, useWorkspaceSetup } from "@/components/SetupStatusNav";
import {
  EntitlementsProvider,
  KillSwitchBanner,
  KillSwitchSidebarControl,
  PlanBadge,
  useEntitlements,
} from "@/components/FeatureGate";
import { Button, useToast } from "@repohive/ui-components";
import { isSelfHostedSetup, resendVerificationEmail } from "@/lib/api";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  featureKey?: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/setup", label: "Setup Wizard", icon: Wand2 },
  { href: "/dashboard/repos", label: "Active Repos", icon: FolderGit2 },
  { href: "/dashboard/runs", label: "Runs", icon: Activity },
  { href: "/dashboard/logs", label: "Logs", icon: ScrollText },
  { href: "/dashboard/approvals", label: "Approvals", icon: CheckSquare },
  { href: "/dashboard/rollbacks", label: "Rollbacks", icon: RotateCcw },
  { href: "/dashboard/plans", label: "Plans", icon: KanbanSquare, featureKey: "plan_and_build" },
  { href: "/dashboard/alerts", label: "Alerts", icon: Bell },
  { href: "/dashboard/schedules", label: "Schedules", icon: Clock, featureKey: "scheduled_runs" },
  { href: "/dashboard/team", label: "Team", icon: Users },
  { href: "/dashboard/billing", label: "Billing", icon: CreditCard },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

function UnverifiedEmailBanner() {
  const { session } = useAuth();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const emailVerified = (session?.user as { email_verified?: boolean } | undefined)?.email_verified;

  if (emailVerified !== false) return null;

  async function handleResend() {
    setSending(true);
    try {
      const res = await resendVerificationEmail();
      setSent(true);
      toast.success(res.detail || "Verification email sent. Check your inbox.");
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : "Could not resend verification email right now.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      role="status"
      className="border-b border-warn/40 bg-warn/10 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <MailWarning className="h-4 w-4 text-warn shrink-0" aria-hidden="true" />
        <span>
          <strong>Verify your email address</strong> ({session?.user?.email}) to secure your workspace and receive notifications.
        </span>
      </div>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="min-h-[44px]"
        disabled={sending || sent}
        onClick={() => void handleResend()}
      >
        {sending ? "Sending..." : sent ? "Email sent" : "Resend verification email"}
      </Button>
    </div>
  );
}

function DashboardFrame({ children }: { children: React.ReactNode }) {
  const [adminHref, setAdminHref] = useState("https://admin.repohive.stashdev.com/");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setAdminHref(adminConsoleUrl(window.location));
  }, []);

  const pathname = usePathname();
  const router = useRouter();
  const { session, logout } = useAuth();
  const { entitlements } = useEntitlements();

  // Close drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Escape key and focus trap for off-canvas mobile drawer
  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const drawerEl = drawerRef.current;
    const focusables = () =>
      drawerEl
        ? Array.from(
            drawerEl.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
          )
        : [];

    const first = focusables()[0];
    first?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setDrawerOpen(false);
        menuButtonRef.current?.focus();
        return;
      }
      if (e.key === "Tab") {
        const items = focusables();
        if (items.length === 0) return;
        const head = items[0];
        const tail = items[items.length - 1];
        if (e.shiftKey && document.activeElement === head) {
          e.preventDefault();
          tail.focus();
        } else if (!e.shiftKey && document.activeElement === tail) {
          e.preventDefault();
          head.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [drawerOpen]);

  const handleLogout = useCallback(async () => {
    setDrawerOpen(false);
    await logout();
    router.push("/login");
  }, [logout, router]);

  const setup = useWorkspaceSetup(session?.onboarding ?? null);
  const selfHosted =
    entitlements?.self_hosted ??
    (session?.onboarding
      ? isSelfHostedSetup(session.onboarding, session.tenant.mode)
      : session?.tenant.mode === "SELF_HOSTED");

  const renderNavLinks = (onNavigate?: () => void) => (
    <>
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(item.href + "/");
        const feature = item.featureKey ? entitlements?.features?.[item.featureKey] : undefined;
        const locked = Boolean(feature && !feature.allowed);
        const lockPlan = feature?.required_plan ? String(feature.required_plan).toUpperCase() : null;
        const label =
          item.href === "/dashboard/billing" && selfHosted
            ? "License"
            : item.label;

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`min-h-[44px] lg:min-h-[38px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
              active
                ? "bg-contrast text-contrast-fg"
                : "text-muted hover:text-ink hover:bg-stone-hover"
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </span>
            {item.href === "/dashboard/setup" && setup && !setup.completed && (
              <span className="h-2 w-2 rounded-full bg-accent shrink-0" aria-label="Setup incomplete" />
            )}
            {locked && (
              <span
                className="inline-flex items-center gap-1 font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-paper/80 text-muted border border-line shrink-0"
                title={`Requires ${lockPlan ?? "upgrade"}`}
              >
                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                {lockPlan ? lockPlan.slice(0, 4) : ""}
              </span>
            )}
          </Link>
        );
      })}
      {session && isSuperAdmin(session) && (
        <a
          href={adminHref}
          className="min-h-[44px] lg:min-h-[38px] flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-muted hover:bg-stone-hover hover:text-ink"
        >
          <Shield className="h-4 w-4 shrink-0" aria-hidden="true" /> Admin
        </a>
      )}
    </>
  );

  const renderUserFooter = () => (
    <div className="p-4 border-t border-line flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-ink truncate">
          {session?.user?.name ?? "Admin"}
        </div>
        <div className="text-[11px] font-mono text-muted truncate">
          {session?.user?.email}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <ThemeToggle />
        <Button
          type="button"
          className="min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0"
          onClick={() => void handleLogout()}
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-paper text-ink">
      {/* Slim sticky mobile top bar (< lg) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 border-b border-line bg-stone/95 backdrop-blur-sm px-3 flex items-center justify-between gap-2">
        <Link href="/dashboard" className="flex items-center gap-2 text-ink min-w-0">
          <BrandMark className="h-7 w-7 shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold text-sm leading-tight truncate">
              RepoHive
            </div>
            <div className="font-mono text-[10px] text-muted truncate max-w-[140px]">
              {session?.tenant?.slug ?? "workspace"}
            </div>
          </div>
        </Link>
        <div className="flex items-center gap-2 shrink-0">
          {entitlements?.plan && <PlanBadge plan={entitlements.plan} />}
          <button
            ref={menuButtonRef}
            type="button"
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setDrawerOpen(true)}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-line bg-surface text-ink hover:bg-stone-hover transition-colors"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Mobile off-canvas navigation drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-ink/40 backdrop-blur-[1px]"
            aria-hidden="true"
            onClick={() => {
              setDrawerOpen(false);
              menuButtonRef.current?.focus();
            }}
          />
          <div
            id="mobile-nav-drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Workspace navigation"
            className="relative z-10 w-[82vw] max-w-xs h-full bg-stone border-r border-line shadow-xl flex flex-col"
          >
            <div className="h-14 px-4 border-b border-line flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <BrandMark className="h-6 w-6 shrink-0" />
                <span className="font-semibold text-sm truncate">RepoHive</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => {
                  setDrawerOpen(false);
                  menuButtonRef.current?.focus();
                }}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-stone-hover"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Dashboard" className="flex-1 overflow-y-auto p-3 flex flex-col gap-1">
              {renderNavLinks(() => setDrawerOpen(false))}
            </nav>
            {renderUserFooter()}
          </div>
        </div>
      )}

      {/* Desktop persistent sidebar (lg+) */}
      <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-dvh lg:w-64 shrink-0 border-r border-line bg-stone flex-col">
        <div className="px-5 h-16 border-b border-line flex items-center justify-between gap-2">
          <Link href="/dashboard" className="flex items-center gap-2.5 text-ink min-w-0">
            <BrandMark className="h-7 w-7 shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-sm leading-none">RepoHive</div>
              <div className="font-mono text-[11px] text-muted mt-0.5 truncate max-w-[110px]">
                {session?.tenant?.slug ?? "workspace"}
              </div>
            </div>
          </Link>
          {entitlements?.plan && <PlanBadge plan={entitlements.plan} />}
        </div>

        <nav aria-label="Dashboard" className="flex-1 overflow-y-auto p-3 flex flex-col gap-1">
          {renderNavLinks()}
        </nav>

        {renderUserFooter()}
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <UnverifiedEmailBanner />
        {session?.tenant.suspended && (
          <div role="status" className="border-b border-warn/40 bg-warn/10 px-4 sm:px-6 py-4 text-sm text-warn-deep">
            <strong>Workspace suspended.</strong> You can view this workspace. Changes and new runs are paused.
            {session.tenant.suspended_reason && <p className="mt-1 break-words">{session.tenant.suspended_reason}</p>}
          </div>
        )}
        <KillSwitchBanner />
        <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6 lg:p-8 xl:flex-row xl:items-start">
          <main id="main-content" tabIndex={-1} className="min-w-0 w-full max-w-6xl flex-1">{children}</main>
          <aside aria-label="Workspace controls" className="w-full max-w-6xl flex flex-col overflow-hidden rounded-xl border border-line bg-surface pt-3 xl:sticky xl:top-8 xl:w-56 xl:shrink-0">
            <KillSwitchSidebarControl />
            <SetupStatusNav status={setup} />
          </aside>
        </div>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastScope>
      <AuthGuard>
        <EntitlementsProvider>
          <DashboardFrame>{children}</DashboardFrame>
        </EntitlementsProvider>
      </AuthGuard>
    </ToastScope>
  );
}
