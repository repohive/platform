"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { isAdminHost, isSuperAdmin } from "./host";
import { workspaceLoginPath } from "./return-path";
import { usePathname, useRouter } from "next/navigation";
import {
  authLogout,
  authMe,
  getStoredToken,
  setStoredToken,
  type AuthResponseDTO,
} from "./api";

interface AuthContextValue {
  session: AuthResponseDTO | null;
  loading: boolean;
  refresh: () => Promise<AuthResponseDTO | null>;
  forbidden: boolean;
  acceptSession: (next: AuthResponseDTO) => Promise<AuthResponseDTO | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthResponseDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const [forbidden, setForbidden] = useState(false);

  const acceptSession = useCallback(async (next: AuthResponseDTO) => {
    if (isAdminHost(window.location.hostname) && !isSuperAdmin(next)) {
      setSession(null);
      setForbidden(true);
      // Clear only the legacy credential local to this Admin origin.
      // Explicit sign-out below is the only action that revokes a session.
      setStoredToken(null);
      return null;
    }
    setForbidden(false);
    setSession(next);
    return next;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const me = await authMe({ force: true });
      return await acceptSession(me);
    } catch {
      setSession(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [acceptSession]);

  useEffect(() => {
    const path = window.location.pathname;
    const admin = isAdminHost(window.location.hostname);
    if (admin && path === "/login" &&
        new URLSearchParams(window.location.search).get("error") === "forbidden") {
      setStoredToken(null);
    }
    const isPublicAuthPage =
      path === "/login" ||
      path === "/signup" ||
      path === "/forgot-password" ||
      path === "/reset-password";
    if (isPublicAuthPage && !getStoredToken()) {
      // Server middleware already handles signed-in cookie redirects on /login and /signup;
      // skip anonymous /api/v1/auth/me probe so public auth pages never emit a 401 console error.
      setLoading(false);
      return;
    }
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await authLogout();
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider value={{ session, loading, forbidden, refresh, acceptSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { session, loading, forbidden } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !session) {
      const { hostname, pathname: currentPath, search } = window.location;
      if (forbidden) {
        router.replace("/login?error=forbidden");
      } else if (isAdminHost(hostname)) {
        // The dedicated operator login and its Core checks remain unchanged.
        // Root-level console paths; the operator login reads the return from r.
        const current = currentPath === "/admin" ? "/" : currentPath.startsWith("/admin/") ? currentPath.slice("/admin".length) : currentPath;
        const next = encodeURIComponent((current || "/") + search);
        router.replace(`/login?r=${next}`);
      } else {
        router.replace(workspaceLoginPath(currentPath + search));
      }
    }
  }, [loading, session, forbidden, router, pathname]);

  if (loading) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        role="status"
        aria-label="Loading workspace"
        className="min-h-screen flex flex-col lg:flex-row bg-paper"
      >
        <div className="hidden lg:flex w-64 shrink-0 flex-col border-r border-line bg-surface p-5 gap-4">
          <div className="h-7 w-32 rounded-md bg-stone animate-pulse" />
          <div className="h-4 w-44 rounded bg-stone animate-pulse" />
          <div className="mt-4 space-y-2">
            {Array.from({ length: 7 }).map((_, idx) => (
              <div key={idx} className="h-9 w-full rounded-lg bg-stone/80 animate-pulse" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-6 lg:p-8 max-w-6xl space-y-6">
          <div className="h-9 w-56 rounded-lg bg-stone animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="h-24 rounded-xl border border-line bg-surface p-4 space-y-3">
                <div className="h-3 w-20 rounded bg-stone animate-pulse" />
                <div className="h-7 w-16 rounded bg-stone animate-pulse" />
              </div>
            ))}
          </div>
          <div className="h-56 rounded-xl border border-line bg-surface animate-pulse" />
          <span className="sr-only">Loading workspace...</span>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main id="main-content" tabIndex={-1} className="min-h-screen flex items-center justify-center bg-paper text-muted">
        <p role="status" className="text-sm font-mono">Redirecting to sign in...</p>
      </main>
    );
  }

  return <>{children}</>;
}
