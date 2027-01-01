"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, MailCheck } from "lucide-react";
import { PublicHeader } from "@/components/PublicHeader";
import { verifyEmail } from "@/lib/api";

function VerifyEmailBody() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<"verifying" | "verified" | "error">(token ? "verifying" : "error");
  const [message, setMessage] = useState<string>(
    token ? "Verifying your email address..." : "Missing verification token."
  );

  useEffect(() => {
    if (!token) return;
    let active = true;
    verifyEmail(token)
      .then((res) => {
        if (!active) return;
        setState("verified");
        setMessage(res.email ? `${res.email} is now verified.` : "Your email address is verified.");
      })
      .catch((err) => {
        if (!active) return;
        setState("error");
        setMessage(err instanceof Error ? err.message : "This verification link is invalid or has expired.");
      });
    return () => { active = false; };
  }, [token]);

  return (
    <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6 sm:p-8 text-center space-y-5">
      <div className="mx-auto w-11 h-11 rounded-full bg-accent/10 text-accent flex items-center justify-center">
        {state === "verified" ? (
          <CheckCircle2 className="h-5 w-5 text-ok" />
        ) : state === "error" ? (
          <AlertTriangle className="h-5 w-5 text-accent" />
        ) : (
          <MailCheck className="h-5 w-5" />
        )}
      </div>
      <h1 className="font-display text-3xl text-ink">
        {state === "verified"
          ? "Email verified"
          : state === "error"
            ? "Verification failed"
            : "Verifying email"}
      </h1>
      <p className="text-sm text-muted">{message}</p>
      <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
        <Link href="/dashboard" className="rh-button rh-button-primary min-h-[44px] w-full sm:w-auto justify-center">
          Open Dashboard
        </Link>
        {state === "error" && (
          <Link href="/login" className="rh-button rh-button-secondary min-h-[44px] w-full sm:w-auto justify-center">
            Sign in
          </Link>
        )}
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <PublicHeader adminHost={false} />
      <main id="main-content" tabIndex={-1} className="flex-1 flex items-center justify-center p-6">
        <Suspense fallback={<p className="text-sm font-mono text-muted">Loading...</p>}>
          <VerifyEmailBody />
        </Suspense>
      </main>
    </div>
  );
}
