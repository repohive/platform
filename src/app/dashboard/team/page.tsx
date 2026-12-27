"use client";

import { TeamManagementPanel } from "@/components/TeamManagementPanel";

export default function TeamPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-1 border-b border-line pb-5">
        <p className="font-mono text-xs uppercase tracking-wider text-muted">
          Access &amp; Governance
        </p>
        <h1 className="font-display text-3xl text-ink">Team &amp; Roles</h1>
        <p className="text-sm text-muted">
          Manage workspace members, assign owner/maintainer/viewer roles, and issue invite links.
        </p>
      </header>
      <TeamManagementPanel />
    </div>
  );
}
