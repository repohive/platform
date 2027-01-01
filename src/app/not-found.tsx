import Link from "next/link";
import { PublicHeader } from "@/components/PublicHeader";
import { SITE_URL } from "@/lib/urls";

export default function NotFound() {
  const homeUrl = `${SITE_URL.replace(/\/+$/, "")}?redirect=false`;
  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <PublicHeader adminHost={false} />
      <main id="main-content" tabIndex={-1} className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-md rounded-xl border border-line bg-surface p-8 text-center space-y-5">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">404 — Page not found</p>
          <h1 className="font-display text-3xl sm:text-4xl text-ink">We couldn&apos;t find that page</h1>
          <p className="text-sm text-muted">
            The link may have moved, expired, or never existed in this workspace.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link
              href="/dashboard"
              className="rh-button rh-button-primary min-h-[44px] w-full sm:w-auto justify-center"
            >
              Go to Dashboard
            </Link>
            <a
              href={homeUrl}
              className="rh-button rh-button-secondary min-h-[44px] w-full sm:w-auto justify-center"
            >
              Back to Homepage
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
