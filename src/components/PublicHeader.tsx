import Link from "next/link";
import { BrandMark } from "./BrandMark";
import { ThemeToggle } from "./ThemeToggle";
import { DOCS_URL, SITE_URL } from "@/lib/urls";

export function PublicHeader({ adminHost = false }: { adminHost?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3 sm:gap-6">
        <a href={adminHost ? "/admin" : SITE_URL} className="flex items-center gap-2.5 group shrink-0">
          <BrandMark className="w-7 h-7 transition-transform duration-200 group-hover:scale-105" />
          <span className="font-semibold tracking-tight text-ink text-[15px]">
            RepoHive
          </span>
          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-stone text-muted border border-line">
            {adminHost ? "Super-Admin" : "platform"}
          </span>
        </a>

        <nav aria-label="Platform links" className="flex items-center gap-3 sm:gap-5 text-sm shrink-0">
          <a href={SITE_URL} className="hidden sm:inline text-muted hover:text-ink transition-colors">
            Website
          </a>
          <a href={DOCS_URL} className="hidden sm:inline text-muted hover:text-ink transition-colors">
            Docs
          </a>
          <ThemeToggle />
          {!adminHost && (
            <>
              <Link href="/login" className="whitespace-nowrap py-2 text-muted hover:text-ink transition-colors">
                Sign in
              </Link>
              <Link
                href="/signup"
                className="whitespace-nowrap px-3 py-2 sm:px-3.5 rounded-md bg-contrast text-contrast-fg font-medium hover:bg-accent transition-colors"
              >
                Create account
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
