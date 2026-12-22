"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { isAdminHost, isSuperAdmin } from "./host";
import { workspaceLoginPath } from "./return-path";
import { usePathname, useRouter } from "next/navigation";
import {
  authLogout,
  authMe,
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
      const me = await authMe();
      return await acceptSession(me);
    } catch {
      setSession(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [acceptSession]);

  useEffect(() => {
    if (isAdminHost(window.location.hostname) && window.location.pathname === "/login" &&
        new URLSearchParams(window.location.search).get("error") === "forbidden") {
      setStoredToken(null);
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
        const next = encodeURIComponent((pathname || "/dashboard") + search);
        router.replace(`/login?next=${next}`);
      } else {
        router.replace(workspaceLoginPath(currentPath + search));
      }
    }
  }, [loading, session, forbidden, router, pathname]);

  if (loading) {
    return (
      <main id="main-content" tabIndex={-1} className="min-h-screen flex items-center justify-center bg-paper text-muted">
        <p role="status" className="text-sm font-mono">Verifying workspace session...</p>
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
