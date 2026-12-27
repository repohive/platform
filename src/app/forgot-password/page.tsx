"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail } from "lucide-react";
import { Button } from "@repohive/ui-components";
import { PublicHeader } from "@/components/PublicHeader";
import { ToastScope, useToastState } from "@/components/ToastScope";
import { forgotPassword } from "@/lib/api";

function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [, setError] = useToastState("danger");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await forgotPassword(email.trim());
      setSentMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-md space-y-6">
      <div className="text-center space-y-2">
        <div className="mx-auto w-11 h-11 rounded-full bg-accent/10 text-accent flex items-center justify-center">
          <Mail className="h-5 w-5" />
        </div>
        <h1 className="font-display text-3xl text-ink">Reset your password</h1>
        <p className="text-sm text-muted">
          Enter your workspace email and we&apos;ll send you a reset link.
        </p>
      </div>

      <div className="rounded-xl border border-line bg-surface p-6 space-y-4">
        {sentMessage ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-ink">{sentMessage}</p>
            <Link href="/login" className="rh-button rh-button-secondary w-full justify-center">
              Back to Sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="fp-email" className="block text-sm font-medium text-ink">
                Email
              </label>
              <input
                id="fp-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.dev"
                className="rh-input rh-width-full"
              />
            </div>
            <Button variant="primary" className="w-full" type="submit" disabled={busy}>
              {busy ? "Sending..." : "Send Reset Link"}
            </Button>
          </form>
        )}
      </div>

      <p className="text-center text-sm text-muted">
        Remembered your password?{" "}
        <Link href="/login" className="font-medium text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <ToastScope>
      <div className="min-h-screen flex flex-col bg-paper text-ink">
        <PublicHeader adminHost={false} />
        <main id="main-content" tabIndex={-1} className="flex-1 flex items-center justify-center px-6 py-16">
          <ForgotPasswordForm />
        </main>
      </div>
    </ToastScope>
  );
}
