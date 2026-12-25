"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Github } from "lucide-react";
import { PublicHeader } from "@/components/PublicHeader";
import { authSignup, getGithubOAuthStartUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { WORKSPACE_HOME, beginWorkspaceAuthAction } from "@/lib/return-path";
import { PLAN_HINT_LABELS, parsePlanHint, postSignupDestination, type PlanHint } from "@/lib/billing-plan";
import { Button, useToast } from "@repohive/ui-components";
import { ToastScope } from "@/components/ToastScope";

function SignupForm() {
  const router = useRouter();
  const { acceptSession, session, loading: checkingSession } = useAuth();
  const submitting = useRef(false);

  const [planHint, setPlanHint] = useState<PlanHint | null>(null);
  const selectedPlan = planHint ? PLAN_HINT_LABELS[planHint] : null;
  const [planHintRead, setPlanHintRead] = useState(false);
  const destination = postSignupDestination(planHint);

  useEffect(() => {
    // Wait until ?plan= is read so an existing session keeps the chosen plan.
    if (planHintRead && !checkingSession && session && !submitting.current) router.replace(destination);
  }, [planHintRead, checkingSession, session, router, destination]);

  useEffect(() => {
    setPlanHint(parsePlanHint(new URLSearchParams(window.location.search).get("plan")));
    setPlanHintRead(true);
  }, []);

  const [name, setName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  // Transient sign-up feedback is announced as floating toasts.
  const setError = (message: string | null) => { if (message) toast.danger(message); };
  const setOauthNotice = (message: string | null) => { if (message) toast.warning(message); };
  const [openingGithub, setOpeningGithub] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (checkingSession || session || submitting.current) return;
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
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
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <PublicHeader />
      <main id="main-content" tabIndex={-1} className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="mx-auto max-w-md w-full space-y-6">
          <div className="space-y-2">
            <h1 className="font-display text-4xl text-ink">Create your workspace</h1>
            <p className="text-sm text-muted">
              Launch the Guided Setup Wizard right after sign-up to connect GitHub and deploy bots.
            </p>
            {selectedPlan && (
              <p className="text-xs font-mono text-muted">
                You selected <span className="text-ink">{selectedPlan}</span>. New Cloud workspaces start on Cloud Free. {planHint === "PRO" || planHint === "TEAM" ? "After sign-up, Billing opens with this plan selected so you can upgrade with Stripe." : "Compare plans in Billing after setup."}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-line bg-surface p-6 sm:p-8 space-y-5">
            <Button
              className="w-full"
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

            <form onSubmit={onSubmit} className="space-y-4">

              <div className="space-y-1.5">
                <label htmlFor="signup-name" className="block text-sm font-medium text-ink">
                  Your name
                </label>
                <input
                  id="signup-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Tushar Singh"
                  className="rh-input rh-width-full"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-workspace" className="block text-sm font-medium text-ink">
                  Workspace name <span className="text-muted font-normal">(optional)</span>
                </label>
                <input
                  id="signup-workspace"
                  type="text"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Acme Platform"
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
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.dev"
                  className="rh-input rh-width-full"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-password" className="block text-sm font-medium text-ink">
                  Password <span className="text-muted font-normal">(min 8 chars)</span>
                </label>
                <input
                  id="signup-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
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
                disabled={loading || checkingSession || !!session || openingGithub}
              >
                {loading ? "Creating workspace..." : "Create workspace & start setup"}
              </Button>
            </form>
          </div>

          <p className="text-center text-sm text-muted">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-accent hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>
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
