"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { BrainCircuit, CheckCircle2, ShieldCheck } from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { Button, Card, ErrorBanner, InputField, StatusPill } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { Organization, User } from "@/lib/types";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [workspaceSlug, setWorkspaceSlug] = useState("");
  const [orgName, setOrgName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { setSession, health } = useAuth();
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint = mode === "login" ? "/api/v1/auth/login" : "/api/v1/auth/register";
      const payload =
        mode === "login"
          ? { organization_slug: workspaceSlug.trim().toLowerCase(), email, password }
          : { organization_name: orgName, full_name: fullName, email, password };
      const res = await apiFetch<{
        user: User;
        organization: Organization;
      }>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setSession(res.user, res.organization);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo() {
    setMode("login");
    setWorkspaceSlug("urbannest-realty-demo");
    setEmail("admin@urbannest-demo.example.com");
    setPassword("UrbanNestDemo!2026");
    setError(null);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid-cols-2">
        {/* Left context panel */}
        <div className="flex flex-col justify-between bg-slate-900 p-8 text-white">
          <div>
            <div className="mb-6 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500 text-white">
                <BrainCircuit className="h-5 w-5" />
              </div>
              <span className="text-lg font-semibold tracking-tight">LeadMind AI</span>
            </div>
            <h1 className="text-2xl font-semibold leading-snug tracking-tight">
              Know why, when, and how to follow up with every prospect.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Memory-powered AI sales agent for residential real estate, pairing authoritative
              PostgreSQL CRM records with persistent contextual memory via Hindsight.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-slate-200">
              {[
                "Per-prospect isolated Hindsight memory banks",
                "Requirement evolution history (never loses old budgets)",
                "Deterministic Hyderabad property matching & deltas",
                "Human-in-the-loop follow-up approvals & briefings",
              ].map((line) => (
                <li key={line} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 border-t border-slate-800 pt-4 text-xs text-slate-400">
            <div className="flex items-center gap-1.5 text-slate-300">
              <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" />
              <span>Fictional demo dataset: UrbanNest Realty (Hyderabad)</span>
            </div>
          </div>
        </div>

        {/* Right form panel */}
        <div className="p-8">
          <div className="mb-6 flex items-center justify-between">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  mode === "login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode("register")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  mode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                Create Workspace
              </button>
            </div>
            <StatusPill label="DB" status={health?.database.status || "unreachable"} />
          </div>

          <h2 className="text-lg font-semibold text-slate-900">
            {mode === "login" ? "Welcome back" : "Launch your workspace"}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {mode === "login"
              ? "Sign in to manage leads, conversations, and Hindsight memory."
              : "Register an isolated multi-tenant real estate organization."}
          </p>

          {error ? (
            <div className="mt-4">
              <ErrorBanner message={error} />
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === "register" ? (
              <>
                <InputField
                  label="Organization name"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="e.g. Skyline Homes Hyderabad"
                  required
                />
                <InputField
                  label="Full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Aarav Mehta"
                  required
                />
              </>
            ) : null}

            {mode === "login" ? (
              <InputField
                label="Workspace slug"
                type="text"
                autoComplete="organization"
                value={workspaceSlug}
                onChange={(e) => setWorkspaceSlug(e.target.value)}
                placeholder="e.g. urbannest-realty-demo"
                required
              />
            ) : null}

            <InputField
              label="Email address"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              required
            />
            <InputField
              label="Password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "register" ? "At least 8 characters" : "Enter password"}
              required
            />

            <Button type="submit" disabled={submitting} className="w-full py-2.5">
              {submitting
                ? "Please wait..."
                : mode === "login"
                  ? "Sign In"
                  : "Create Workspace"}
            </Button>
          </form>

          <Card className="mt-6 border-indigo-100 bg-indigo-50/50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-slate-700">
                <div className="font-semibold text-indigo-900">Fictional Demo Account</div>
                <div className="mt-0.5 text-[11px] text-slate-600">
                  urbannest-realty-demo · admin@urbannest-demo.example.com
                </div>
              </div>
              <Button variant="secondary" size="sm" type="button" onClick={fillDemo}>
                Fill Demo
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
