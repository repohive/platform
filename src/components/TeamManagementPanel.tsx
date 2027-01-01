"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Link2, Trash2, UserPlus, Users } from "lucide-react";
import { Button, Select } from "@repohive/ui-components";
import { FeatureGate } from "@/components/FeatureGate";
import { useToastState } from "@/components/ToastScope";
import {
  createTeamInvite,
  fetchTeamMembers,
  removeTeamMember,
  revokeTeamInvite,
  updateTeamMemberRole,
  type TeamMemberDTO,
  type TeamRole,
  type WorkspaceInviteDTO,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";

const ROLE_OPTIONS: Array<{ value: TeamRole; label: string }> = [
  { value: "owner", label: "Owner" },
  { value: "maintainer", label: "Maintainer" },
  { value: "viewer", label: "Viewer" },
];

export function TeamManagementPanel() {
  const { session } = useAuth();
  const isOwner = session?.role === "owner" || Boolean(session?.is_admin);
  const [members, setMembers] = useState<TeamMemberDTO[]>([]);
  const [invites, setInvites] = useState<WorkspaceInviteDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("maintainer");
  const [creating, setCreating] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<TeamMemberDTO | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [latestUrl, setLatestUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchTeamMembers();
      setMembers(data.members);
      setInvites(data.invites);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load team members.");
    } finally {
      setLoading(false);
    }
  }, [setError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createTeamInvite({
        email: email.trim() || null,
        role,
      });
      setInvites((prev) => [created, ...prev]);
      setLatestUrl(created.invite_url ?? null);
      setEmail("");
      setNotice("Invite link created. Share it with your teammate.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create invite.");
    } finally {
      setCreating(false);
    }
  }

  async function handleCopyLatest() {
    if (!latestUrl) return;
    await navigator.clipboard.writeText(latestUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleRevoke(inviteId: string) {
    setError(null);
    try {
      await revokeTeamInvite(inviteId);
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
      setNotice("Invite revoked.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke invite.");
    }
  }

  async function handleRoleChange(userId: string, nextRole: TeamRole) {
    setError(null);
    try {
      const updated = await updateTeamMemberRole(userId, nextRole);
      setMembers((prev) => prev.map((m) => (m.user_id === userId ? updated : m)));
      setNotice(`Updated ${updated.email} to ${updated.role}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update role.");
    }
  }

  async function handleRemove(member: TeamMemberDTO) {
    if (member.role === "owner") return;
    setError(null);
    setRemovingId(member.user_id);
    try {
      await removeTeamMember(member.user_id);
      setMembers((prev) => prev.filter((m) => m.user_id !== member.user_id));
      setConfirmRemove(null);
      setNotice(`Removed ${member.email} from the workspace.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove member.");
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <FeatureGate
      feature="gov.rbac_roles"
      title="Team Members & Role-Based Access"
      description="Invite teammates with owner, maintainer, or viewer roles and manage workspace access."
    >
      <div className="space-y-6">
        {isOwner && (
          <form
            onSubmit={handleCreateInvite}
            className="rounded-xl border border-line bg-surface p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-accent" />
              <h2 className="font-semibold text-base text-ink">Create Invite Link</h2>
            </div>
            <p className="text-xs text-muted">
              Generate a one-time invite link valid for 7 days. Leave email blank to create a link any signed-in teammate can accept.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <div className="space-y-1.5">
                <label htmlFor="invite-email" className="block text-xs font-medium text-muted">
                  Email (optional)
                </label>
                <input
                  id="invite-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teammate@company.dev"
                  className="rh-input rh-width-full"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="invite-role" className="block text-xs font-medium text-muted">
                  Role
                </label>
                <Select
                  id="invite-role"
                  aria-label="Invite role"
                  fullWidth
                  value={role}
                  onValueChange={(v) => { if (v) setRole(v as TeamRole); }}
                  options={ROLE_OPTIONS}
                />
              </div>
              <Button variant="primary" type="submit" disabled={creating}>
                <Link2 className="h-4 w-4" />
                {creating ? "Creating..." : "Create Invite Link"}
              </Button>
            </div>

            {latestUrl && (
              <div className="rounded-lg border border-ok/30 bg-ok/10 p-3 flex flex-wrap items-center justify-between gap-2">
                <code className="font-mono text-xs text-ink break-all">{latestUrl}</code>
                <Button size="sm" variant="secondary" type="button" onClick={() => void handleCopyLatest()}>
                  {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy Link"}
                </Button>
              </div>
            )}
          </form>
        )}

        <div className="rounded-xl border border-line bg-surface overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-muted" />
              <h2 className="font-semibold text-sm text-ink">
                Workspace Members ({members.length})
              </h2>
            </div>
          </div>
          <div className="md:hidden divide-y divide-stone">
            {members.map((m) => (
              <div key={m.user_id} className="p-4 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-ink break-words">{m.name || m.email}</div>
                    <div className="font-mono text-xs text-muted break-all">{m.email}</div>
                  </div>
                  <span className="font-mono text-xs uppercase px-2 py-0.5 rounded bg-stone text-ink shrink-0">
                    {m.role}
                  </span>
                </div>
                {isOwner && m.role !== "owner" && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <div className="w-36">
                      <Select
                        aria-label={`Role for ${m.email}`}
                        size="sm"
                        fullWidth
                        value={m.role}
                        onValueChange={(v) => {
                          if (v && v !== m.role) void handleRoleChange(m.user_id, v as TeamRole);
                        }}
                        options={ROLE_OPTIONS}
                      />
                    </div>
                    {confirmRemove?.user_id === m.user_id ? (
                      <>
                        <Button
                          size="sm"
                          variant="danger"
                          className="min-h-[44px]"
                          type="button"
                          disabled={removingId === m.user_id}
                          onClick={() => void handleRemove(m)}
                        >
                          {removingId === m.user_id ? "Removing..." : "Confirm remove"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="min-h-[44px]"
                          type="button"
                          onClick={() => setConfirmRemove(null)}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="danger"
                        className="min-h-[44px]"
                        type="button"
                        onClick={() => setConfirmRemove(m)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone text-xs font-mono uppercase text-muted border-b border-line">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Role</th>
                  {isOwner && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone">
                {loading ? (
                  <tr>
                    <td colSpan={isOwner ? 3 : 2} className="px-4 py-6 text-center text-muted">
                      Loading members...
                    </td>
                  </tr>
                ) : (
                  members.map((m) => (
                    <tr key={m.user_id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-ink">{m.name}</div>
                        <div className="text-xs text-muted font-mono">
                          {m.email}
                          {m.github_login ? ` · @${m.github_login}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {isOwner ? (
                          <div className="max-w-[160px]">
                            <Select
                              aria-label={`Role for ${m.email}`}
                              size="sm"
                              fullWidth
                              value={m.role}
                              onValueChange={(v) => {
                                if (v && v !== m.role) void handleRoleChange(m.user_id, v as TeamRole);
                              }}
                              options={ROLE_OPTIONS}
                            />
                          </div>
                        ) : (
                          <span className="font-mono text-xs uppercase px-2 py-0.5 rounded bg-stone text-ink">
                            {m.role}
                          </span>
                        )}
                      </td>
                      {isOwner && (
                        <td className="px-4 py-3 text-right">
                          {m.role === "owner" ? (
                            <span className="font-mono text-xs text-muted">Workspace owner</span>
                          ) : confirmRemove?.user_id === m.user_id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="danger"
                                className="min-h-[44px]"
                                type="button"
                                disabled={removingId === m.user_id}
                                onClick={() => void handleRemove(m)}
                              >
                                {removingId === m.user_id ? "Removing..." : "Confirm"}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="min-h-[44px]"
                                type="button"
                                onClick={() => setConfirmRemove(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              variant="danger"
                              className="min-h-[44px]"
                              type="button"
                              onClick={() => setConfirmRemove(m)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Remove
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-surface overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line">
            <h2 className="font-semibold text-sm text-ink">
              Pending Invites ({invites.length})
            </h2>
          </div>
          {invites.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted">No pending invites.</p>
          ) : (
            <div className="divide-y divide-stone">
              {invites.map((inv) => (
                <div
                  key={inv.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <div className="font-mono text-xs text-ink">
                      {inv.email ?? "Open invite link"} · <span className="uppercase">{inv.role}</span>
                    </div>
                    <div className="text-xs text-muted mt-0.5">
                      Created by {inv.created_by_email} · expires{" "}
                      {new Date(inv.expires_at).toLocaleDateString()}
                    </div>
                  </div>
                  {isOwner && (
                    <Button
                      size="sm"
                      variant="secondary"
                      type="button"
                      onClick={() => void handleRevoke(inv.id)}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </FeatureGate>
  );
}
