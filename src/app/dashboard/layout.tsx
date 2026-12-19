"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  CheckSquare,
  CreditCard,
  FolderGit2,
  KanbanSquare,
  LayoutDashboard,
  LogOut,
  RotateCcw,
  ScrollText,
  Settings,
  Wand2,
} from "lucide-react";
import { AuthGuard, useAuth } from "@/lib/auth";
import { BrandMark } from "@/components/BrandMark";
import { SetupStatusNav } from "@/components/SetupStatusNav";
import {
  EntitlementsProvider,
  KillSwitchBanner,
  KillSwitchSidebarControl,
  PlanBadge,
  useEntitlements,
} from "@/components/FeatureGate";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/setup", label: "Setup Wizard", icon: Wand2 },
  { href: "/dashboard/repos", label: "Active Repos", icon: FolderGit2 },
  { href: "/dashboard/runs", label: "Runs", icon: Activity },
  { href: "/dashboard/logs", label: "Logs", icon: ScrollText },
  { href: "/dashboard/approvals", label: "Approvals", icon: CheckSquare },
  { href: "/dashboard/rollbacks", label: "Rollbacks", icon: RotateCcw },
  { href: "/dashboard/plans", label: "Plans", icon: KanbanSquare },
  { href: "/dashboard/billing", label: "Billing & Beta", icon: CreditCard },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

function DashboardFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, logout } = useAuth();
  const { entitlements } = useEntitlements();

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  const onboardingDone = session?.onboarding?.completed ?? false;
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
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f7f5f0] text-[#141413]">
      <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-[#ddd8cc] bg-[#efece4] flex flex-col">
        <div className="px-5 h-16 border-b border-[#ddd8cc] flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2.5 text-[#141413] min-w-0">
            <BrandMark className="h-7 w-7 shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-sm leading-none">RepoHive</div>
              <div className="font-mono text-[11px] text-[#52514c] mt-0.5 truncate max-w-[110px]">
                {session?.tenant?.slug ?? "workspace"}
              </div>
            </div>
          </Link>
          {entitlements?.plan && <PlanBadge plan={entitlements.plan} />}
        </div>

        <nav ref={navRef} aria-label="Dashboard" className="relative flex-1 p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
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
                    ? "bg-[#181816] text-[#f7f5f0]"
                    : "text-[#52514c] hover:text-[#141413] hover:bg-[#e5e0d4]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.href === "/dashboard/setup" && !onboardingDone && (
                  <span className="h-2 w-2 rounded-full bg-[#c23e1b]" aria-label="Setup incomplete" />
                )}
              </Link>
            );
          })}
        </nav>

        <KillSwitchSidebarControl />

        <SetupStatusNav />

        <div className="p-4 border-t border-[#ddd8cc] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#141413] truncate">
              {session?.user?.name ?? "Admin"}
            </div>
            <div className="text-[11px] font-mono text-[#52514c] truncate">
              {session?.user?.email}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="p-2 rounded-md border border-[#c6bfb0] text-[#52514c] hover:text-[#141413] hover:border-[#141413] transition-colors"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <KillSwitchBanner />
        <main className="flex-1 min-w-0 p-6 lg:p-8 max-w-6xl w-full">{children}</main>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <EntitlementsProvider>
        <DashboardFrame>{children}</DashboardFrame>
      </EntitlementsProvider>
    </AuthGuard>
  );
}
