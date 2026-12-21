"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Github } from "lucide-react";
import { PublicHeader } from "@/components/PublicHeader";
import { authLogin, getGithubOAuthStartUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";

function LoginForm({ adminHost }: { adminHost: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const { acceptSession, forbidden, session, loading: checkingSession } = useAuth();
  const nextPath = adminHost ? "/admin" : params.get("next") || "/dashboard";
  const denied = adminHost && (forbidden || params.get("error") === "forbidden");

  useEffect(() => {
    if (adminHost && session) router.replace("/admin");
  }, [adminHost, session, router]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const auth = await authLogin({ email: email.trim(), password });
      if (!(await acceptSession(auth))) {
        window.history.replaceState(null, "", "/login?error=forbidden");
        return;
      }
      if (!adminHost) router.push(nextPath.startsWith("/") ? nextPath : "/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid email or password");
    } finally {
      setLoading(false);
    }
  }

  async function onGithubClick() {
    setOauthNotice(null);
    const url = getGithubOAuthStartUrl(nextPath);
    try {
      const res = await fetch(url, { redirect: "manual", credentials: "include" });
      if (res.status === 503) {
        const body = await res.json().catch(() => ({}));
        setOauthNotice(
          body.detail ||
            "GitHub OAuth is not configured on this server. Sign in with email and password."
        );
        return;
      }
      window.location.href = url;
    } catch {
      window.location.href = url;
    }
  }

  return (
    <div className="mx-auto max-w-md w-full space-y-6">
      <div className="space-y-2">
        <h1 className="font-display text-4xl text-ink">{adminHost ? "RepoHive Super-Admin" : "Sign in to RepoHive"}</h1>
        <p className="text-sm text-muted">
          {adminHost ? "Authorized operators only" : "Access your workspace dashboard, Guided Setup Wizard, and agent run logs."}
        </p>
      </div>

      {denied && (
        <p role="alert" className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-accent-deep">
          403 — Not an authorized super-admin
        </p>
      )}

      <div className="rounded-xl border border-line bg-surface p-6 sm:p-8 space-y-5">
        <button
          type="button"
          onClick={onGithubClick}
          className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-md border border-ink text-sm font-medium text-ink hover:bg-contrast hover:text-contrast-fg transition-colors"
        >
          <Github className="h-4 w-4" />
          Continue with GitHub
        </button>

        {oauthNotice && (
          <div
            role="status"
            className="rounded-lg border border-warn/30 bg-warn/10 px-3.5 py-2.5 text-xs text-warn-deep"
          >
            {oauthNotice}
          </div>
        )}

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-line" />
          <span className="px-3 text-xs font-mono text-muted">or email</span>
          <div className="flex-grow border-t border-line" />
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-sm text-accent-deep"
            >
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="login-email" className="block text-sm font-medium text-ink">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.dev"
              className="w-full rounded-md border border-line-strong bg-paper px-3.5 py-2.5 text-sm text-ink"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="block text-sm font-medium text-ink">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-md border border-line-strong bg-paper px-3.5 py-2.5 text-sm text-ink"
            />
          </div>

          <button
            type="submit"
            disabled={loading || (adminHost && checkingSession)}
            className="w-full px-4 py-2.5 rounded-md bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-60 transition-colors"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </div>

      {!adminHost && <p className="text-center text-sm text-muted">
        New to RepoHive?{" "}
        <Link href="/signup" className="font-medium text-accent hover:underline">
          Create a free workspace
        </Link>
      </p>}
    </div>
  );
}

export default function LoginScreen({ adminHost }: { adminHost: boolean }) {
  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <PublicHeader adminHost={adminHost} />
      <main id="main-content" tabIndex={-1} className="flex-1 flex items-center justify-center px-6 py-16">
        <Suspense fallback={<div className="text-sm font-mono text-muted">Loading...</div>}>
          <LoginForm adminHost={adminHost} />
        </Suspense>
      </main>
    </div>
  );
}
