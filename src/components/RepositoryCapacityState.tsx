import Link from "next/link";
import type { RepositoryCapacity } from "@/lib/repository-capacity";
import { Button } from "@repohive/ui-components";

export function RepositoryCapacityState({
  capacity, loading, onRefresh, showManageLink = true,
}: {
  capacity: RepositoryCapacity | null;
  loading: boolean;
  onRefresh?: () => void;
  showManageLink?: boolean;
}) {
  if (loading) return <p role="status" className="text-sm text-muted">Checking repository allowance…</p>;
  if (!capacity) return (
    <div className="space-y-1 text-sm text-muted">
      <p role="status">Repository allowance unavailable.</p>
      {onRefresh && <Button variant="link" type="button" onClick={onRefresh}>Reload repository status</Button>}
    </div>
  );
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-muted">
      <p>{capacity.discovered} discovered · {capacity.active}{capacity.cloud && ` / ${capacity.limit}`} activated
        {capacity.cloud && ` · ${capacity.remaining} slots left on ${capacity.plan}`}
      </p>
      {capacity.cloud && <p>Paused repositories still use a slot.</p>}
      {capacity.cloud && capacity.remaining === 0 && (
        <>
          <p>
            {capacity.active > capacity.limit ? "This workspace is above its current allowance. " : "Your plan’s repository slots are full. "}
            {capacity.active > capacity.limit
              ? "Existing slot assignments are kept, but new bot work is blocked until the workspace is within its allowance."
              : "Existing eligible repositories keep their slots."}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1">
            {showManageLink && <>
              <Link href="/dashboard/repos" className="text-accent-deep underline">Manage activated repositories</Link>
              <span aria-hidden="true">·</span>
            </>}
            <Link href="/dashboard/billing" className="text-accent-deep underline">View plans</Link>
          </p>
        </>
      )}
    </div>
  );
}
