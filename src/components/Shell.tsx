"use client";

import { StatusPill } from "@repohive/ui-components";

export function Shell({
  children,
  demo = false,
}: {
  children: React.ReactNode;
  demo?: boolean;
}) {
  return (
    <div className="space-y-6">
      {demo && (
        <div className="rounded-lg border border-line bg-stone px-4 py-2.5 text-xs text-muted flex items-center justify-between gap-4">
          <span>
            Showing sample workspace telemetry because no live repository runs have been synced yet.
          </span>
          <span className="font-mono text-ink">sample-mode</span>
        </div>
      )}
      {children}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return <StatusPill status={status} size="sm" className="rh-font-mono rh-text-xs" />;
}
