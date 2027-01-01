"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Github } from "lucide-react";
import { authLogin, getGithubOAuthStartUrl, startSamlSsoByEmail } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { WORKSPACE_HOME, beginWorkspaceAuthAction, isReferencePagePath, workspaceReturnParam } from "@/lib/return-path";
import { adminReturnPath } from "@/lib/host";
import { Button, useToast } from "@repohive/ui-components";
import { ToastScope } from "@/components/ToastScope";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthSwitchLink } from "../AuthSwitchLink";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string; ssoEmail?: string }>({});
  const [showSso, setShowSso] = useState(false);
  const [ssoEmail, setSsoEmail] = useState("");
  const [ssoLoading, setSsoLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const setError = (message: string | null) => { if (message) toast.danger(message); };
  const setOauthNotice = (message: string | null) => { if (message) toast.warning(message); };
  const [openingGithub, setOpeningGithub] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedEmail = email.trim();
    const errs: { email?: string; password?: string } = {};
    if (!trimmedEmail) errs.email = "Enter your email address.";
    else if (!EMAIL_RE.test(trimmedEmail)) errs.email = "Enter a valid email address.";
    if (!password) errs.password = "Enter your password.";
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    if (!adminHost && !beginWorkspaceAuthAction(submitting, !checkingSession && !existingSession)) return;
    setError(null);
    setLoading(true);
    try {
      const auth = await authLogin({ email: trimmedEmail, password });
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

  async function onSsoSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = ssoEmail.trim();
    if (!trimmed || !EMAIL_RE.test(trimmed)) {
      setFieldErrors({ ssoEmail: "Enter a valid work email address." });
      return;
    }
    setFieldErrors({});
    setSsoLoading(true);
    setError(null);
    try {
      const res = await startSamlSsoByEmail(trimmed);
      window.location.href = res.redirect_url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "SSO is not configured for that email domain.");
      setSsoLoading(false);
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
    <div className="mx-auto max-w-md w-full space-y-5">
      <div className="space-y-1.5">
        <h1 className="font-display text-3xl sm:text-4xl text-ink">
          {adminHost ? "RepoHive Super-Admin" : showSso ? "Sign in with SSO" : "Sign in to RepoHive"}
        </h1>
        <p className="text-sm text-muted">
          {adminHost
            ? "Authorized operators only"
            : showSso
              ? "Enter your work email and we'll redirect you to your organization's identity provider."
              : "Access your workspace dashboard, Guided Setup Wizard, and agent run logs."}
        </p>
      </div>

      {denied && (
        <p role="alert" className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-accent-deep">
          403 — Not an authorized super-admin
        </p>
      )}

      <div className="rounded-xl border border-line bg-surface p-5 sm:p-8 space-y-5">
        {showSso && !adminHost ? (
          <form noValidate onSubmit={onSsoSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-sso-email" className="block text-sm font-medium text-ink">
                Work email
              </label>
              <input
                id="login-sso-email"
                type="email"
                autoComplete="email"
                value={ssoEmail}
                onChange={(e) => {
                  setSsoEmail(e.target.value);
                  if (fieldErrors.ssoEmail) setFieldErrors((prev) => ({ ...prev, ssoEmail: undefined }));
                }}
                aria-invalid={fieldErrors.ssoEmail ? true : undefined}
                aria-describedby={fieldErrors.ssoEmail ? "login-sso-email-error" : undefined}
                placeholder="you@company.com"
                className={`rh-input rh-width-full ${fieldErrors.ssoEmail ? "border-accent" : ""}`}
              />
              {fieldErrors.ssoEmail && (
                <p id="login-sso-email-error" role="alert" className="text-xs text-accent-deep">
                  {fieldErrors.ssoEmail}
                </p>
              )}
            </div>

            <Button
              variant="primary"
              className="w-full min-h-[44px]"
              type="submit"
              disabled={ssoLoading}
            >
              {ssoLoading ? "Redirecting to SSO..." : "Continue with SSO"}
            </Button>

            <button
              type="button"
              onClick={() => {
                setShowSso(false);
                setFieldErrors({});
              }}
              className="inline-flex items-center gap-1.5 min-h-[44px] text-sm text-muted hover:text-ink transition-colors"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to email &amp; password
            </button>
          </form>
        ) : (
          <>
            <Button
              className="w-full min-h-[44px]"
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

            <form noValidate onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="login-email" className="block text-sm font-medium text-ink">
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }}
                  aria-invalid={fieldErrors.email ? true : undefined}
                  aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
                  placeholder="you@company.dev"
                  className={`rh-input rh-width-full ${fieldErrors.email ? "border-accent" : ""}`}
                />
                {fieldErrors.email && (
                  <p id="login-email-error" role="alert" className="text-xs text-accent-deep">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="login-password" className="block text-sm font-medium text-ink">
                    Password
                  </label>
                  {!adminHost && (
                    <Link href="/forgot-password" className="text-xs text-accent hover:underline py-1">
                      Forgot password?
                    </Link>
                  )}
                </div>
                <PasswordInput
                  id="login-password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }}
                  error={fieldErrors.password}
                  placeholder="••••••••"
                />
                {fieldErrors.password && (
                  <p id="login-password-error" role="alert" className="text-xs text-accent-deep">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <Button
                variant="primary"
                className="w-full min-h-[44px]"
                type="submit"
                disabled={loading || checkingSession || (!adminHost && (existingSession || openingGithub))}
              >
                {loading ? "Signing in..." : "Sign in"}
              </Button>
            </form>

            {!adminHost && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setShowSso(true);
                    setFieldErrors({});
                  }}
                  disabled={checkingSession || existingSession}
                  className="min-h-[44px] px-2 text-sm font-medium text-muted hover:text-accent hover:underline transition-colors"
                >
                  Sign in with SSO
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {!adminHost && (
        <p className="text-center text-sm text-muted">
          New to RepoHive?{" "}
          <AuthSwitchLink to="/signup" className="font-medium text-accent hover:underline">
            Create a workspace
          </AuthSwitchLink>
        </p>
      )}
    </div>
  );
}

export default function LoginScreen({
  adminHost,
  referenceReauth = false,
}: {
  adminHost: boolean;
  referenceReauth?: boolean;
}) {
  return (
    <ToastScope>
      <LoginForm adminHost={adminHost} referenceReauth={referenceReauth} />
    </ToastScope>
  );
}
