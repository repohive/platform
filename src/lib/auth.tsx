"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  authLogout,
  authMe,
  type AuthResponseDTO,
} from "./api";

interface AuthContextValue {
  session: AuthResponseDTO | null;
  loading: boolean;
  refresh: () => Promise<AuthResponseDTO | null>;
  setSession: (next: AuthResponseDTO | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthResponseDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await authMe();
      setSession(me);
      return me;
    } catch {
      setSession(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await authLogout();
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider value={{ session, loading, refresh, setSession, logout }}>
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
  const { session, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !session) {
      const next = encodeURIComponent((pathname || "/dashboard") + window.location.search);
      router.replace(`/login?next=${next}`);
    }
  }, [loading, session, router, pathname]);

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
