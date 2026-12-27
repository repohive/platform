"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Users } from "lucide-react";
import { Button } from "@repohive/ui-components";
import { PublicHeader } from "@/components/PublicHeader";
import { ToastScope, useToastState } from "@/components/ToastScope";
import { acceptTeamInvite } from "@/lib/api";
import { useAuth } from "@/lib/auth";

function InviteAcceptBody() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const { session, loading: authLoading, refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState<{ slug: string; role: string } | null>(null);
  const [, setError] = useToastState("danger");

  const token = params.token;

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
    <div className="w-full max-w-md rounded-xl border border-line bg-surface p-8 space-y-6">
      <div className="text-center space-y-2">
        <div className="mx-auto w-11 h-11 rounded-full bg-accent/10 text-accent flex items-center justify-center">
          {accepted ? <CheckCircle2 className="h-5 w-5 text-ok" /> : <Users className="h-5 w-5" />}
        </div>
        <h1 className="font-display text-3xl text-ink">
          {accepted ? "Welcome to the workspace" : "Workspace Invitation"}
        </h1>
        <p className="text-sm text-muted">
          {accepted
            ? `You joined ${accepted.slug} as ${accepted.role}. Redirecting to dashboard...`
            : "Accept this invite to join the RepoHive workspace."}
        </p>
      </div>

      {accepted ? (
        <div className="text-center">
          <Link href="/dashboard" className="rh-button rh-button-primary">
            Open Dashboard
          </Link>
        </div>
      ) : authLoading ? (
        <p className="text-center text-sm font-mono text-muted">Checking session...</p>
      ) : !session ? (
        <div className="space-y-3 text-center">
          <p className="text-sm text-muted">Sign in or create an account to accept this invite.</p>
          <div className="flex flex-col gap-2">
            <Link
              href={`/login?r=${encodeURIComponent(`/invite/${token}`)}`}
              className="rh-button rh-button-primary w-full justify-center"
            >
              Sign in to accept
            </Link>
            <Link
              href="/signup"
              className="rh-button rh-button-secondary w-full justify-center"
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
            className="w-full"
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
        <main id="main-content" tabIndex={-1} className="flex-1 flex items-center justify-center px-6 py-16">
          <InviteAcceptBody />
        </main>
      </div>
    </ToastScope>
  );
}
