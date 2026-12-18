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
        <div className="rounded-lg border border-[#ddd8cc] bg-[#efece4] px-4 py-2.5 text-xs text-[#52514c] flex items-center justify-between gap-4">
          <span>
            Showing sample workspace telemetry because no live repository runs have been synced yet.
          </span>
          <span className="font-mono text-[#141413]">sample-mode</span>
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
      ? "bg-[#0f766e]/10 text-[#0f766e] border-[#0f766e]/30"
      : s === "FAILED" || s === "CANCELED"
        ? "bg-[#c23e1b]/10 text-[#c23e1b] border-[#c23e1b]/30"
        : "bg-[#efece4] text-[#52514c] border-[#ddd8cc]";
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded border font-mono text-xs ${tone}`}>
      {status}
    </span>
  );
}
