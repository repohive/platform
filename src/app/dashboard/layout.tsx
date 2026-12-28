"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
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
  LogOut,
  RotateCcw,
  ScrollText,
  Settings,
  Shield,
  Users,
  Wand2,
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
import { Button } from "@repohive/ui-components";
import { isSelfHostedSetup } from "@/lib/api";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/setup", label: "Setup Wizard", icon: Wand2 },
  { href: "/dashboard/repos", label: "Active Repos", icon: FolderGit2 },
  { href: "/dashboard/runs", label: "Runs", icon: Activity },
  { href: "/dashboard/logs", label: "Logs", icon: ScrollText },
  { href: "/dashboard/approvals", label: "Approvals", icon: CheckSquare },
  { href: "/dashboard/rollbacks", label: "Rollbacks", icon: RotateCcw },
  { href: "/dashboard/plans", label: "Plans", icon: KanbanSquare },
  { href: "/dashboard/alerts", label: "Alerts", icon: Bell },
  { href: "/dashboard/schedules", label: "Schedules", icon: Clock },
  { href: "/dashboard/team", label: "Team", icon: Users },
  { href: "/dashboard/billing", label: "Billing & Beta", icon: CreditCard },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

function DashboardFrame({ children }: { children: React.ReactNode }) {
  // Resolved after mount so the server and client render the same href.
  const [adminHref, setAdminHref] = useState("https://admin.repohive.stashdev.com/admin");
  useEffect(() => {
    setAdminHref(adminConsoleUrl(window.location));
  }, []);
  const pathname = usePathname();
  const router = useRouter();
  const { session, logout } = useAuth();
  const { entitlements } = useEntitlements();

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  const setup = useWorkspaceSetup(session?.onboarding ?? null);
  const selfHosted =
    entitlements?.self_hosted ??
    (session?.onboarding
      ? isSelfHostedSetup(session.onboarding, session.tenant.mode)
      : session?.tenant.mode === "SELF_HOSTED");
  const navRef = useRef<HTMLElement | null>(null);

  // On phones the nav is a horizontal scroller; keep the current page's item visible.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || window.innerWidth >= 1024) return;
    const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (!active) return;
    nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, [pathname]);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-paper text-ink">
      <aside className="w-full lg:sticky lg:top-0 lg:h-dvh lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-line bg-stone flex flex-col">
        <div className="px-5 h-16 border-b border-line flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2.5 text-ink min-w-0">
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

        <nav ref={navRef} aria-label="Dashboard" className="relative flex-1 p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            if (item.href === "/dashboard/setup" && setup?.completed) return null;
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`shrink-0 min-h-11 lg:min-h-0 flex items-center justify-between gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  active
                    ? "bg-contrast text-contrast-fg"
                    : "text-muted hover:text-ink hover:bg-stone-hover"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.href === "/dashboard/billing" && selfHosted ? "License & Beta" : item.label}</span>
                </span>
                {item.href === "/dashboard/setup" && (
                  <span className="h-2 w-2 rounded-full bg-accent" aria-label="Setup incomplete" />
                )}
              </Link>
            );
          })}
          {session && isSuperAdmin(session) && (
            <a href={adminHref} className="flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-muted hover:bg-stone-hover hover:text-ink">
              <Shield className="h-4 w-4" aria-hidden="true" /> Admin
            </a>
          )}
        </nav>

        <div className="p-4 border-t border-line flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink truncate">
              {session?.user?.name ?? "Admin"}
            </div>
            <div className="text-[11px] font-mono text-muted truncate">
              {session?.user?.email}
            </div>
          </div>
          <div className="rh-display-flex-row rh-items-center rh-gap-8">
          <ThemeToggle />
          <Button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
>
            <LogOut className="h-4 w-4" />
          </Button>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        {session?.tenant.suspended && (
          <div role="status" className="border-b border-warn/40 bg-warn/10 px-6 py-4 text-sm text-warn-deep">
            <strong>Workspace suspended.</strong> You can view this workspace. Changes and new runs are paused.
            {session.tenant.suspended_reason && <p className="mt-1 break-words">{session.tenant.suspended_reason}</p>}
          </div>
        )}
        <KillSwitchBanner />
        <div className="flex flex-1 flex-col gap-6 p-6 lg:p-8 xl:flex-row xl:items-start">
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
