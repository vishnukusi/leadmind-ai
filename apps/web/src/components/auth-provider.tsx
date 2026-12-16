"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { ApiError, apiFetch, getStoredToken, setStoredToken } from "@/lib/api";
import type { Organization, SystemHealth, User } from "@/lib/types";

interface AuthContextValue {
  user: User | null;
  organization: Organization | null;
  health: SystemHealth | null;
  loading: boolean;
  sessionError: string | null;
  refreshHealth: () => Promise<void>;
  retrySession: () => Promise<void>;
  setSession: (token: string, user: User, org: Organization) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  const refreshHealth = useCallback(async () => {
    try {
      const data = await apiFetch<SystemHealth>("/api/v1/health");
      setHealth(data);
    } catch {
      setHealth({
        status: "degraded",
        app_name: "LeadMind AI",
        version: "unknown",
        environment: "unknown",
        database: { status: "unreachable", detail: "Backend API unreachable" },
        hindsight: { status: "unreachable", detail: "Backend API unreachable" },
        llm: { status: "unconfigured", detail: "Backend API unreachable" },
        messaging: { simulated_enabled: false, whatsapp_configured: false },
        timestamp: new Date().toISOString(),
      });
    }
  }, []);

  const loadSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      await refreshHealth();
      setSessionError(null);
      setUnauthenticated(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setSessionError(null);
    const mePromise = apiFetch<{ user: User; organization: Organization }>("/api/v1/auth/me")
      .then((me) => {
        setUser(me.user);
        setOrganization(me.organization);
        setSessionError(null);
        setUnauthenticated(false);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          setStoredToken(null);
          setUser(null);
          setOrganization(null);
          setSessionError(null);
          setUnauthenticated(true);
        } else {
          setSessionError(
            err instanceof Error
              ? err.message
              : "Could not verify your session right now. Please retry."
          );
        }
      });
    await Promise.all([refreshHealth(), mePromise]);
    setLoading(false);
  }, [refreshHealth]);

  useEffect(() => {
    loadSession();
    const interval = setInterval(refreshHealth, 30000);
    return () => {
      clearInterval(interval);
    };
  }, [loadSession, refreshHealth]);

  useEffect(() => {
    if (!loading && unauthenticated && !user && pathname !== "/login") {
      router.replace("/login");
    }
  }, [loading, unauthenticated, user, pathname, router]);

  const setSession = useCallback((token: string, nextUser: User, nextOrg: Organization) => {
    setStoredToken(token);
    setUser(nextUser);
    setOrganization(nextOrg);
    setSessionError(null);
    setUnauthenticated(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setOrganization(null);
    setUnauthenticated(true);
    router.replace("/login");
  }, [router]);

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        health,
        loading,
        sessionError,
        refreshHealth,
        retrySession: loadSession,
        setSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
