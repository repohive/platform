"use client";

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
  const s = status.toUpperCase();
  const tone =
    s === "DONE" || s === "SUCCEEDED" || s === "ACTIVE" || s === "COMPLETED"
      ? "bg-ok/10 text-ok border-ok/30"
      : s === "FAILED" || s === "CANCELED"
        ? "bg-accent/10 text-accent border-accent/30"
        : "bg-stone text-muted border-line";
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded border font-mono text-xs ${tone}`}>
      {status}
    </span>
  );
}
