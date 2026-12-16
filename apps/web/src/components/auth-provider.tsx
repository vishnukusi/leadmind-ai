"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { apiFetch, getStoredToken, setStoredToken } from "@/lib/api";
import type { Organization, SystemHealth, User } from "@/lib/types";

interface AuthContextValue {
  user: User | null;
  organization: Organization | null;
  health: SystemHealth | null;
  loading: boolean;
  refreshHealth: () => Promise<void>;
  setSession: (token: string, user: User, org: Organization) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [loading, setLoading] = useState(true);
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

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      await refreshHealth();
      const token = getStoredToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const me = await apiFetch<{ user: User; organization: Organization }>("/api/v1/auth/me");
        if (active) {
          setUser(me.user);
          setOrganization(me.organization);
        }
      } catch {
        setStoredToken(null);
        if (active) {
          setUser(null);
          setOrganization(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    bootstrap();
    const interval = setInterval(refreshHealth, 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [refreshHealth]);

  useEffect(() => {
    if (!loading && !user && pathname !== "/login") {
      router.replace("/login");
    }
  }, [loading, user, pathname, router]);

  const setSession = useCallback((token: string, nextUser: User, nextOrg: Organization) => {
    setStoredToken(token);
    setUser(nextUser);
    setOrganization(nextOrg);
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
    router.replace("/login");
  }, [router]);

  return (
    <AuthContext.Provider
      value={{ user, organization, health, loading, refreshHealth, setSession, logout }}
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
