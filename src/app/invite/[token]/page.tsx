"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Users } from "lucide-react";
import { Button } from "@repohive/ui-components";
import { PublicHeader } from "@/components/PublicHeader";
import { ToastScope, useToastState } from "@/components/ToastScope";
import { ApiError, acceptTeamInvite, previewTeamInvite, type TeamInvitePreviewDTO } from "@/lib/api";
import { useAuth } from "@/lib/auth";

function InviteAcceptBody() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const { session, loading: authLoading, refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState<{ slug: string; role: string } | null>(null);
  const [checkingInvite, setCheckingInvite] = useState(true);
  const [inviteInfo, setInviteInfo] = useState<TeamInvitePreviewDTO | null>(null);
  const [invalidReason, setInvalidReason] = useState<string | null>(null);
  const [, setError] = useToastState("danger");

  const token = params.token;

  useEffect(() => {
    let active = true;
    async function check() {
      if (!token || token.trim().length < 8) {
        if (active) {
          setInvalidReason("This invitation link is invalid.");
          setCheckingInvite(false);
        }
        return;
      }
      try {
        const res = await previewTeamInvite(token);
        if (!active) return;
        if (res.valid === false) {
          setInvalidReason(res.detail || "This invitation link is invalid or has expired.");
        } else {
          setInviteInfo(res);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && (err.status === 404 || err.status === 410 || err.status === 400)) {
          // 404 on a specific token means invalid/expired invite (unless the preview route itself doesn't exist yet).
          const msg = err.message || "";
          if (msg.toLowerCase() === "not found" && err.status === 404) {
            // Core may not have the preview route yet; let the user proceed or show invalid if token looks bogus.
            if (!/^[A-Za-z0-9_-]{16,}$/.test(token)) {
              setInvalidReason("This invitation link is invalid or has expired.");
            }
          } else {
            setInvalidReason(msg || "This invitation link is invalid or has expired.");
          }
        }
      } finally {
        if (active) setCheckingInvite(false);
      }
    }
    void check();
    return () => { active = false; };
  }, [token]);

  async function handleAccept() {
    setBusy(true);
    setError(null);
    try {
      const res = await acceptTeamInvite(token);
      setAccepted({ slug: res.tenant_slug, role: res.role });
      await refresh();
      setTimeout(() => router.push("/dashboard"), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept invite.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6 sm:p-8 space-y-6">
      <div className="text-center space-y-2">
        <div className="mx-auto w-11 h-11 rounded-full bg-accent/10 text-accent flex items-center justify-center">
          {invalidReason ? (
            <AlertTriangle className="h-5 w-5 text-accent" />
          ) : accepted ? (
            <CheckCircle2 className="h-5 w-5 text-ok" />
          ) : (
            <Users className="h-5 w-5" />
          )}
        </div>
        <h1 className="font-display text-3xl text-ink">
          {invalidReason
            ? "Invitation unavailable"
            : accepted
              ? "Welcome to the workspace"
              : inviteInfo?.tenant_name
                ? `Join ${inviteInfo.tenant_name}`
                : "Workspace Invitation"}
        </h1>
        <p className="text-sm text-muted">
          {invalidReason
            ? invalidReason
            : accepted
              ? `You joined ${accepted.slug} as ${accepted.role}. Redirecting to dashboard...`
              : inviteInfo?.role
                ? `You've been invited to join as ${inviteInfo.role}.`
                : "Accept this invite to join the RepoHive workspace."}
        </p>
      </div>

      {checkingInvite ? (
        <p role="status" className="text-center text-sm font-mono text-muted">Checking invitation...</p>
      ) : invalidReason ? (
        <div className="flex flex-col gap-2 text-center">
          <p className="text-xs text-muted">Ask a workspace owner or admin to send you a fresh invite link.</p>
          <Link href="/dashboard" className="rh-button rh-button-primary min-h-[44px] w-full justify-center">
            Go to Dashboard
          </Link>
        </div>
      ) : accepted ? (
        <div className="text-center">
          <Link href="/dashboard" className="rh-button rh-button-primary min-h-[44px] justify-center">
            Open Dashboard
          </Link>
        </div>
      ) : authLoading ? (
        <p role="status" className="text-center text-sm font-mono text-muted">Checking session...</p>
      ) : !session ? (
        <div className="space-y-3 text-center">
          <p className="text-sm text-muted">Sign in or create an account to accept this invite.</p>
          <div className="flex flex-col gap-2">
            <Link
              href={`/login?r=${encodeURIComponent(`/invite/${token}`)}`}
              className="rh-button rh-button-primary min-h-[44px] w-full justify-center"
            >
              Sign in to accept
            </Link>
            <Link
              href={`/signup?r=${encodeURIComponent(`/invite/${token}`)}`}
              className="rh-button rh-button-secondary min-h-[44px] w-full justify-center"
            >
              Create an account
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-muted text-center">
            Signed in as <strong className="text-ink font-mono">{session.user.email}</strong>
          </p>
          <Button
            variant="primary"
            className="w-full min-h-[44px]"
            type="button"
            disabled={busy}
            onClick={() => void handleAccept()}
          >
            {busy ? "Joining workspace..." : "Accept Invitation"}
          </Button>
        </div>
      )}
    </div>
  );
}

export default function InvitePage() {
  return (
    <ToastScope>
      <div className="min-h-screen flex flex-col bg-paper text-ink">
        <PublicHeader adminHost={false} />
        <main id="main-content" tabIndex={-1} className="flex-1 flex items-center justify-center p-6">
          <InviteAcceptBody />
        </main>
      </div>
    </ToastScope>
  );
}
