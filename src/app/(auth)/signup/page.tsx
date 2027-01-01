"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Github } from "lucide-react";
import { authSignup, getGithubOAuthStartUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { beginWorkspaceAuthAction, workspaceReturnParam } from "@/lib/return-path";
import { PLAN_HINT_LABELS, parsePlanHint, postSignupDestination, type PlanHint } from "@/lib/billing-plan";
import { Button, useToast } from "@repohive/ui-components";
import { ToastScope } from "@/components/ToastScope";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthSwitchLink } from "../AuthSwitchLink";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function SignupForm() {
  const router = useRouter();
  const { acceptSession, session, loading: checkingSession } = useAuth();
  const submitting = useRef(false);

  const [planHint, setPlanHint] = useState<PlanHint | null>(null);
  const [returnTarget, setReturnTarget] = useState<string | null>(null);
  const selectedPlan = planHint ? PLAN_HINT_LABELS[planHint] : null;
  const [planHintRead, setPlanHintRead] = useState(false);
  const destination = returnTarget ?? postSignupDestination(planHint);

  useEffect(() => {
    if (planHintRead && !checkingSession && session && !submitting.current) router.replace(destination);
  }, [planHintRead, checkingSession, session, router, destination]);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setPlanHint(parsePlanHint(sp.get("plan")));
    if (sp.has("r") || sp.has("next")) {
      setReturnTarget(workspaceReturnParam(sp));
    }
    setPlanHintRead(true);
  }, []);

  const [name, setName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string; password?: string }>({});
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const setError = (message: string | null) => { if (message) toast.danger(message); };
  const setOauthNotice = (message: string | null) => { if (message) toast.warning(message); };
  const [openingGithub, setOpeningGithub] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (checkingSession || session || submitting.current) return;
    const errs: { name?: string; email?: string; password?: string } = {};
    if (!name.trim()) errs.name = "Enter your full name.";
    if (!email.trim()) errs.email = "Enter your work email.";
    else if (!EMAIL_RE.test(email.trim())) errs.email = "Enter a valid email address.";
    if (password.length < 8) errs.password = "Password must be at least 8 characters.";
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setError(null);
    if (!beginWorkspaceAuthAction(submitting, !checkingSession && !session)) return;
    setLoading(true);
    try {
      const auth = await authSignup({
        name: name.trim(),
        email: email.trim(),
        password,
        workspace_name: workspaceName.trim() || undefined,
      });
      if (!(await acceptSession(auth))) {
        submitting.current = false;
        return;
      }
      router.replace(destination);
    } catch (err) {
      submitting.current = false;
      setError(err instanceof Error ? err.message : "Could not create workspace");
    } finally {
      setLoading(false);
    }
  }

  async function onGithubClick() {
    if (!beginWorkspaceAuthAction(submitting, !checkingSession && !session)) return;
    setOpeningGithub(true);
    setOauthNotice(null);
    let leaving = false;
    try {
      const url = getGithubOAuthStartUrl(destination);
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
            "GitHub OAuth is not configured on this server. Create your workspace with email below."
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
        <h1 className="font-display text-3xl sm:text-4xl text-ink">Create your RepoHive workspace</h1>
        <p className="text-sm text-muted">
          Connect GitHub, bring your own LLM key, and activate automated repository maintenance in minutes.
        </p>
        {selectedPlan && (
          <p className="inline-flex items-center rounded-md border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-mono text-accent-deep">
            Selected plan: {selectedPlan}
          </p>
        )}
      </div>

      <div className="rounded-xl border border-line bg-surface p-5 sm:p-8 space-y-5">
        <Button
          className="w-full min-h-[44px]"
          type="button"
          onClick={onGithubClick}
          loading={openingGithub}
          disabled={checkingSession || !!session || loading || openingGithub}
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
            <label htmlFor="signup-name" className="block text-sm font-medium text-ink">
              Full name
            </label>
            <input
              id="signup-name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }}
              aria-invalid={fieldErrors.name ? true : undefined}
              aria-describedby={fieldErrors.name ? "signup-name-error" : undefined}
              placeholder="Your full name"
              className={`rh-input rh-width-full ${fieldErrors.name ? "border-accent" : ""}`}
            />
            {fieldErrors.name && (
              <p id="signup-name-error" role="alert" className="text-xs text-accent-deep">
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-workspace" className="block text-sm font-medium text-ink">
              Workspace name <span className="text-muted font-normal">(optional)</span>
            </label>
            <input
              id="signup-workspace"
              type="text"
              autoComplete="organization"
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              placeholder="Acme Engineering"
              className="rh-input rh-width-full"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-email" className="block text-sm font-medium text-ink">
              Work email
            </label>
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }}
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={fieldErrors.email ? "signup-email-error" : undefined}
              placeholder="you@company.dev"
              className={`rh-input rh-width-full ${fieldErrors.email ? "border-accent" : ""}`}
            />
            {fieldErrors.email && (
              <p id="signup-email-error" role="alert" className="text-xs text-accent-deep">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-password" className="block text-sm font-medium text-ink">
              Password <span className="text-muted font-normal">(min 8 chars)</span>
            </label>
            <PasswordInput
              id="signup-password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }}
              error={fieldErrors.password}
              placeholder="••••••••"
            />
            {fieldErrors.password && (
              <p id="signup-password-error" role="alert" className="text-xs text-accent-deep">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <Button
            variant="primary"
            className="w-full min-h-[44px]"
            type="submit"
            disabled={loading || checkingSession || !!session || openingGithub}
          >
            {loading ? "Creating workspace..." : "Create workspace & start setup"}
          </Button>
        </form>
      </div>

      <p className="text-center text-sm text-muted">
        Already have an account?{" "}
        <AuthSwitchLink to="/login" className="font-medium text-accent hover:underline">
          Sign in
        </AuthSwitchLink>
      </p>
    </div>
  );
}

export default function SignupPage() {
  return (
    <ToastScope>
      <SignupForm />
    </ToastScope>
  );
}
