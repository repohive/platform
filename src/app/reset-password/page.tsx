"use client";

import { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { Button } from "@repohive/ui-components";
import { PublicHeader } from "@/components/PublicHeader";
import { ToastScope, useToastState } from "@/components/ToastScope";
import { resetPassword } from "@/lib/api";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialToken = searchParams.get("token") ?? "";
  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [, setError] = useToastState("danger");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await resetPassword(token.trim(), password);
      setDone(true);
      setTimeout(() => router.push("/login"), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-md space-y-6">
      <div className="text-center space-y-2">
        <div className="mx-auto w-11 h-11 rounded-full bg-accent/10 text-accent flex items-center justify-center">
          <KeyRound className="h-5 w-5" />
        </div>
        <h1 className="font-display text-3xl text-ink">Choose a new password</h1>
        <p className="text-sm text-muted">
          All active sessions will be signed out once your password is updated.
        </p>
      </div>

      <div className="rounded-xl border border-line bg-surface p-6 space-y-4">
        {done ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-ok font-medium">
              Password updated. Redirecting to sign in...
            </p>
            <Link href="/login" className="rh-button rh-button-primary w-full justify-center">
              Sign in now
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            {!initialToken && (
              <div className="space-y-1.5">
                <label htmlFor="rp-token" className="block text-sm font-medium text-ink">
                  Reset Token
                </label>
                <input
                  id="rp-token"
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="rst_..."
                  className="rh-input rh-width-full rh-font-mono"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <label htmlFor="rp-pw" className="block text-sm font-medium text-ink">
                New Password
              </label>
              <input
                id="rp-pw"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="rh-input rh-width-full"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rp-confirm" className="block text-sm font-medium text-ink">
                Confirm New Password
              </label>
              <input
                id="rp-confirm"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Repeat new password"
                className="rh-input rh-width-full"
              />
            </div>
            <Button variant="primary" className="w-full" type="submit" disabled={busy || !token.trim()}>
              {busy ? "Updating..." : "Update Password"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <ToastScope>
      <div className="min-h-screen flex flex-col bg-paper text-ink">
        <PublicHeader adminHost={false} />
        <main id="main-content" tabIndex={-1} className="flex-1 flex items-center justify-center px-6 py-16">
          <Suspense fallback={<div className="text-sm font-mono text-muted">Loading...</div>}>
            <ResetPasswordForm />
          </Suspense>
        </main>
      </div>
    </ToastScope>
  );
}
