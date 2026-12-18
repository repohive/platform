"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Github } from "lucide-react";
import { PublicHeader } from "@/components/PublicHeader";
import { authSignup, getGithubOAuthStartUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function SignupPage() {
  const router = useRouter();
  const { setSession } = useAuth();

  const [name, setName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    try {
      const auth = await authSignup({
        name: name.trim(),
        email: email.trim(),
        password,
        workspace_name: workspaceName.trim() || undefined,
      });
      setSession(auth);
      router.push("/dashboard/setup");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create workspace");
    } finally {
      setLoading(false);
    }
  }

  async function onGithubClick() {
    setOauthNotice(null);
    const url = getGithubOAuthStartUrl("/dashboard/setup");
    try {
      const res = await fetch(url, { redirect: "manual", credentials: "include" });
      if (res.status === 503) {
        const body = await res.json().catch(() => ({}));
        setOauthNotice(
          body.detail ||
            "GitHub OAuth is not configured on this server. Create your workspace with email below."
        );
        return;
      }
      window.location.href = url;
    } catch {
      window.location.href = url;
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f5f0] text-[#141413]">
      <PublicHeader />
      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="mx-auto max-w-md w-full space-y-6">
          <div className="space-y-2">
            <h1 className="font-display text-4xl text-[#141413]">Create your workspace</h1>
            <p className="text-sm text-[#52514c]">
              Launch the Guided Setup Wizard right after sign-up to connect GitHub and deploy bots.
            </p>
          </div>

          <div className="rounded-xl border border-[#ddd8cc] bg-white p-6 sm:p-8 space-y-5">
            <button
              type="button"
              onClick={onGithubClick}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-md border border-[#141413] text-sm font-medium text-[#141413] hover:bg-[#141413] hover:text-[#f7f5f0] transition-colors"
            >
              <Github className="h-4 w-4" />
              Continue with GitHub
            </button>

            {oauthNotice && (
              <div
                role="status"
                className="rounded-lg border border-[#b45309]/30 bg-[#b45309]/10 px-3.5 py-2.5 text-xs text-[#78350f]"
              >
                {oauthNotice}
              </div>
            )}

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[#ddd8cc]" />
              <span className="px-3 text-xs font-mono text-[#52514c]">or email</span>
              <div className="flex-grow border-t border-[#ddd8cc]" />
            </div>

            <form onSubmit={onSubmit} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#c23e1b]/40 bg-[#c23e1b]/10 px-3.5 py-2.5 text-sm text-[#8a260c]"
                >
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="signup-name" className="block text-sm font-medium text-[#141413]">
                  Your name
                </label>
                <input
                  id="signup-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Tushar Singh"
                  className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2.5 text-sm text-[#141413]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-workspace" className="block text-sm font-medium text-[#141413]">
                  Workspace name <span className="text-[#52514c] font-normal">(optional)</span>
                </label>
                <input
                  id="signup-workspace"
                  type="text"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Acme Platform"
                  className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2.5 text-sm text-[#141413]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-email" className="block text-sm font-medium text-[#141413]">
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
                  className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2.5 text-sm text-[#141413]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-password" className="block text-sm font-medium text-[#141413]">
                  Password <span className="text-[#52514c] font-normal">(min 8 chars)</span>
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
                  className="w-full rounded-md border border-[#c6bfb0] bg-[#f7f5f0] px-3.5 py-2.5 text-sm text-[#141413]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full px-4 py-2.5 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315] disabled:opacity-60 transition-colors"
              >
                {loading ? "Creating workspace..." : "Create workspace & start setup"}
              </button>
            </form>
          </div>

          <p className="text-center text-sm text-[#52514c]">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-[#c23e1b] hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
