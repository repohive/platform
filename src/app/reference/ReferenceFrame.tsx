import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/BrandMark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { REFERENCE_HUB_PATH, REFERENCE_PATTERN_PATH, REFERENCE_UI_PATH } from "@/lib/return-path";

const tabs = [
  { href: REFERENCE_HUB_PATH, label: "References" },
  { href: REFERENCE_UI_PATH, label: "UI Components" },
  { href: REFERENCE_PATTERN_PATH, label: "Pattern" },
] as const;

export function ReferenceFrame({ active, title, children }: {
  active: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/dashboard" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-ink">
            <BrandMark className="h-7 w-7" />
            RepoHive Platform
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Design reference" className="flex flex-wrap items-center gap-1">
              {tabs.map(({ href, label }) => (
                <Link
                  key={href}
                  href={href}
                  prefetch={false}
                  aria-current={active === href ? "page" : undefined}
                  className={
                    "inline-flex min-h-10 items-center rounded-md px-3 text-sm font-medium " +
                    (active === href ? "bg-stone text-ink" : "text-muted hover:bg-stone hover:text-ink")
                  }
                >
                  {label}
                </Link>
              ))}
            </nav>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl space-y-5 px-2 py-4 sm:px-6 sm:py-6">
        <div className="space-y-1.5">
          <p className="font-mono text-xs uppercase tracking-wide text-muted">Design reference</p>
          <h1 className="font-display text-4xl tracking-tight">{title}</h1>
        </div>
        {children}
      </main>
    </div>
  );
}
