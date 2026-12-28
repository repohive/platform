"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Github } from "lucide-react";
import { PublicHeader } from "@/components/PublicHeader";
import { authLogin, getGithubOAuthStartUrl, startSamlSsoByEmail } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { WORKSPACE_HOME, beginWorkspaceAuthAction, isReferencePagePath, workspaceReturnParam } from "@/lib/return-path";
import { adminReturnPath } from "@/lib/host";
import { Button, useToast } from "@repohive/ui-components";
import { ToastScope } from "@/components/ToastScope";

function LoginForm({ adminHost, referenceReauth }: { adminHost: boolean; referenceReauth: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const { acceptSession, forbidden, session, loading: checkingSession } = useAuth();
  const nextPath = adminHost ? adminReturnPath(params) : workspaceReturnParam(params);
  const reauthenticate = !adminHost && referenceReauth && isReferencePagePath(nextPath);
  const existingSession = !!session && !reauthenticate;
  const submitting = useRef(false);
  const denied = adminHost && (forbidden || params.get("error") === "forbidden");

  useEffect(() => {
    if (adminHost && session) router.replace(nextPath);
    else if (!checkingSession && existingSession && !submitting.current) router.replace(WORKSPACE_HOME);
  }, [adminHost, checkingSession, existingSession, session, router, nextPath]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showSso, setShowSso] = useState(false);
  const [ssoEmail, setSsoEmail] = useState("");
  const [ssoLoading, setSsoLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  // Transient sign-in feedback is announced as floating toasts.
  const setError = (message: string | null) => { if (message) toast.danger(message); };
  const setOauthNotice = (message: string | null) => { if (message) toast.warning(message); };
  const [openingGithub, setOpeningGithub] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!adminHost && !beginWorkspaceAuthAction(submitting, !checkingSession && !existingSession)) return;
    setError(null);
    setLoading(true);
    try {
      const auth = await authLogin({ email: email.trim(), password });
      if (!(await acceptSession(auth))) {
        submitting.current = false;
        window.history.replaceState(null, "", "/login?error=forbidden");
        return;
      }
      if (!adminHost) router.replace(nextPath);
    } catch (err) {
      submitting.current = false;
      setError(err instanceof Error ? err.message : "Invalid email or password");
    } finally {
      setLoading(false);
    }
  }

  async function onAdminGithubClick() {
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

  async function onGithubClick() {
    if (!beginWorkspaceAuthAction(submitting, !checkingSession && !existingSession)) return;
    setOpeningGithub(true);
    setOauthNotice(null);
    let leaving = false;
    try {
      const url = getGithubOAuthStartUrl(nextPath);
      let res: Response | undefined;
      try {
        res = await fetch(url, { redirect: "manual", credentials: "include" });
      } catch {
        // Preserve direct navigation when the OAuth probe cannot be read.
      }
      if (res?.status === 503) {
        const body = await res.json().catch(() => ({}));
        setOauthNotice(
          body.detail ||
            "GitHub OAuth is not configured on this server. Sign in with email and password."
        );
        return;
      }
      window.location.href = url;
      leaving = true;
    } catch {
      setOauthNotice("Could not open GitHub sign-in. Please try again.");
    } finally {
      if (!leaving) {
        submitting.current = false;
        setOpeningGithub(false);
      }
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
        <Button
          className="w-full"
          type="button"
          onClick={adminHost ? onAdminGithubClick : onGithubClick}
          loading={!adminHost && openingGithub}
          disabled={!adminHost && (checkingSession || existingSession || loading || openingGithub)}
        >
          <Github className="h-4 w-4" />
          Continue with GitHub
        </Button>

          <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-line" />
          <span className="px-3 text-xs font-mono text-muted">or email</span>
          <div className="flex-grow border-t border-line" />
        </div>

        <form onSubmit={onSubmit} className="space-y-4">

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
              className="rh-input rh-width-full"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="login-password" className="block text-sm font-medium text-ink">
                Password
              </label>
              {!adminHost && (
                <Link href="/forgot-password" className="text-xs text-accent hover:underline">
                  Forgot password?
                </Link>
              )}
            </div>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="rh-input rh-width-full"
            />
          </div>

          <Button
            variant="primary"
            className="w-full"
            type="submit"
            disabled={loading || checkingSession || (!adminHost && (existingSession || openingGithub))}
          >
            {loading ? "Signing in..." : "Sign in"}
          </Button>
        </form>

        {!adminHost && (
          <div className="pt-4 border-t border-line space-y-3">
            {!showSso ? (
              <Button
                type="button"
                className="w-full"
                onClick={() => setShowSso(true)}
                disabled={checkingSession || existingSession}
              >
                Sign in with SSO (SAML 2.0)
              </Button>
            ) : (
              <form
                className="space-y-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSsoLoading(true);
                  setError(null);
                  try {
                    const res = await startSamlSsoByEmail(ssoEmail.trim());
                    window.location.href = res.redirect_url;
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : "No SAML SSO workspace found for that work email."
                    );
                    setSsoLoading(false);
                  }
                }}
              >
                <div className="space-y-1.5">
                  <label htmlFor="sso-email" className="block text-sm font-medium text-ink">
                    Work Email for SAML SSO
                  </label>
                  <input
                    id="sso-email"
                    type="email"
                    required
                    value={ssoEmail}
                    onChange={(e) => setSsoEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="rh-input rh-width-full"
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    type="submit"
                    variant="primary"
                    className="flex-1"
                    disabled={ssoLoading}
                  >
                    {ssoLoading ? "Redirecting..." : "Continue with SSO"}
                  </Button>
                  <Button type="button" onClick={() => setShowSso(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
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

export default function LoginScreen({ adminHost, referenceReauth }: {
  adminHost: boolean;
  referenceReauth: boolean;
}) {
  return (
    <ToastScope>
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <PublicHeader adminHost={adminHost} />
      <main id="main-content" tabIndex={-1} className="flex-1 flex items-center justify-center px-6 py-16">
        <Suspense fallback={<div className="text-sm font-mono text-muted">Loading...</div>}>
          <LoginForm adminHost={adminHost} referenceReauth={referenceReauth} />
        </Suspense>
      </main>
    </div>
    </ToastScope>
  );
}
