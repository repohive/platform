"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Activity, ArrowLeft, Building2, Inbox, LayoutDashboard, LogOut, ScrollText } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { ToastScope } from "@/components/ToastScope";
import { Button, useToast } from "@repohive/ui-components";
import { ThemeToggle } from "@/components/ThemeToggle";
import { isAdminHost, isSuperAdmin } from "@/lib/host";
import { AuthGuard, useAuth } from "@/lib/auth";
import "./admin.css";

const navigation = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/tenants", label: "Tenants", icon: Building2 },
  { href: "/contacts", label: "Support inbox", icon: Inbox },
  { href: "/runs", label: "Runs", icon: Activity },
  { href: "/audit", label: "Audit log", icon: ScrollText },
];

function AdminFrame({ children }: { children: ReactNode }) {
  const { session, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const toast = useToast();

  const dedicatedHost = typeof window !== "undefined" && isAdminHost(window.location.hostname);
  if (!session || !isSuperAdmin(session)) {
    return (
      <main id="main-content" tabIndex={-1} className="grid min-h-screen place-content-center gap-4 p-6">
        <BrandMark />
        <h1 className="font-display text-4xl">403 — Super-admin access required</h1>
        <Link className="admin-link" href="/dashboard">
          Back to dashboard
        </Link>
      </main>
    );
  }

  async function signOut() {
    setLeaving(true);
    try {
      await logout();
      router.replace("/login");
    } catch {
      toast.danger("Sign out failed. Please try again.");
      setLeaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-paper text-ink lg:flex">
      <aside className="flex flex-col border-b border-line bg-stone lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <Link href="/" className="rh-display-flex-row rh-items-center rh-gap-12">
            <BrandMark />
            <span>
              <strong className="block text-sm">RepoHive</strong>
              <span className="font-mono text-xs text-muted">Super-admin</span>
            </span>
          </Link>
          <ThemeToggle />
        </div>
        <nav aria-label="Administration" className="flex gap-1 overflow-x-auto p-3 lg:flex-col">
          {navigation.map(({ href, label, icon: Icon }) => {
            // The browser URL is the root-level path; tolerate an internal /admin prefix.
            const current = pathname === "/admin" ? "/" : pathname.startsWith("/admin/") ? pathname.slice("/admin".length) : pathname;
            const active = href === "/" ? current === "/" : current === href || current.startsWith(href + "/");
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium ${active ? "bg-contrast text-contrast-fg" : "text-muted hover:bg-stone-hover hover:text-ink"}`}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-2 lg:mt-auto lg:flex-wrap lg:py-4">
          {!dedicatedHost && <Link
            href="/dashboard"
            className="flex items-center gap-2 text-sm text-muted hover:text-ink lg:mb-3 lg:w-full"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Back to dashboard
          </Link>}
          <span
            className="hidden min-w-0 flex-1 truncate text-xs text-muted lg:block"
            title={session.user.email}
          >
            {session.user.email}
          </span>
          <Button
            type="button"
            onClick={signOut}
            disabled={leaving}
            aria-label="Sign out"
            title="Sign out"
>
            <LogOut size={16} aria-hidden="true" />
          </Button>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 py-7 sm:px-8 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-7xl space-y-6">{children}</div>
      </main>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <ToastScope>
        <AdminFrame>{children}</AdminFrame>
      </ToastScope>
    </AuthGuard>
  );
}
