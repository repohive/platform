"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Github } from "lucide-react";
import { PublicHeader } from "@/components/PublicHeader";
import { authSignup, getGithubOAuthStartUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { WORKSPACE_HOME, beginWorkspaceAuthAction } from "@/lib/return-path";

export default function SignupPage() {
  const router = useRouter();
  const { acceptSession, session, loading: checkingSession } = useAuth();
  const submitting = useRef(false);

  useEffect(() => {
    if (!checkingSession && session && !submitting.current) router.replace(WORKSPACE_HOME);
  }, [checkingSession, session, router]);
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);

  useEffect(() => {
    const plan = new URLSearchParams(window.location.search).get("plan")?.toLowerCase();
    const labels: Record<string, string> = {
      free: "Cloud Free ($0, BYOK)",
      pro: "Cloud Pro ($29/mo)",
      team: "Cloud Team ($99/mo)",
      enterprise: "Cloud Enterprise (custom)",
    };
    if (plan && Object.prototype.hasOwnProperty.call(labels, plan)) setSelectedPlan(labels[plan]);
  }, []);

  const [name, setName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);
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
      router.replace("/dashboard/setup");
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
      const url = getGithubOAuthStartUrl("/dashboard/setup");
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
                You selected <span className="text-ink">{selectedPlan}</span>. New Cloud workspaces start on Cloud Free. Compare plans in Billing after setup.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-line bg-surface p-6 sm:p-8 space-y-5">
            <button
              type="button"
              onClick={onGithubClick}
              aria-busy={openingGithub}
              disabled={checkingSession || !!session || loading || openingGithub}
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
                  className="w-full rounded-md border border-line-strong bg-paper px-3.5 py-2.5 text-sm text-ink"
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
                  className="w-full rounded-md border border-line-strong bg-paper px-3.5 py-2.5 text-sm text-ink"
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
                  className="w-full rounded-md border border-line-strong bg-paper px-3.5 py-2.5 text-sm text-ink"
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
                  className="w-full rounded-md border border-line-strong bg-paper px-3.5 py-2.5 text-sm text-ink"
                />
              </div>

              <button
                type="submit"
                disabled={loading || checkingSession || !!session || openingGithub}
                className="w-full px-4 py-2.5 rounded-md bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-60 transition-colors"
              >
                {loading ? "Creating workspace..." : "Create workspace & start setup"}
              </button>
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
