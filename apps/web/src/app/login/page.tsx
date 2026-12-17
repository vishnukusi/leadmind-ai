"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Brain, Eye, EyeOff } from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { ChangeLine } from "@/components/memory/RequirementThread";
import { StatusPill } from "@/components/ui";
import { Button, ErrorState, IconButton } from "@/components/ui/core";
import { apiFetch } from "@/lib/api";
import type { Organization, User } from "@/lib/types";
import { cx } from "@/lib/utils/format";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [workspaceSlug, setWorkspaceSlug] = useState("");
  const [orgName, setOrgName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { setSession, health } = useAuth();
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint =
        mode === "login" ? "/api/v1/auth/login" : "/api/v1/auth/register";
      const payload =
        mode === "login"
          ? {
              organization_slug: workspaceSlug.trim().toLowerCase(),
              email: email.trim(),
              password,
            }
          : {
              organization_name: orgName.trim(),
              full_name: fullName.trim(),
              email: email.trim(),
              password,
            };
      const res = await apiFetch<{ user: User; organization: Organization }>(
        endpoint,
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      );
      setSession(res.user, res.organization);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function signInWithDemo() {
    const demo = {
      organization_slug: "urbannest-realty-demo",
      email: "admin@urbannest-demo.example.com",
      password: "UrbanNestDemo!2026",
    };
    setMode("login");
    setWorkspaceSlug(demo.organization_slug);
    setEmail(demo.email);
    setPassword(demo.password);
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: User; organization: Organization }>(
        "/api/v1/auth/login",
        { method: "POST", body: JSON.stringify(demo) }
      );
      setSession(res.user, res.organization);
      router.replace("/");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The demo workspace is unavailable. Please try again shortly."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="relative flex flex-col justify-center gap-7 overflow-hidden bg-ink px-7 py-12 text-white sm:px-12 lg:px-20">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-md bg-memory text-white">
            <Brain aria-hidden className="size-4" />
          </span>
          <span className="font-semibold tracking-tight">LeadMind AI</span>
        </div>

        <h1 className="max-w-[16ch] text-display font-semibold leading-tight tracking-tight">
          Remember every buyer, across every conversation.
        </h1>

        <p className="max-w-[54ch] text-body text-slate-300">
          A sales agent with persistent Hindsight memory and an authoritative
          PostgreSQL CRM. It recalls what buyers said, notices when their needs
          change, and prepares the next step for your approval.
        </p>

        <div className="hidden w-full max-w-md rounded-lg bg-surface p-4 text-ink sm:block">
          <p className="text-label text-muted">Fictional example · UrbanNest Realty</p>
          <p className="mt-1 text-body text-ink">Arjun Rao, preferred location</p>
          <p className="mt-1 text-section">
            <ChangeLine from="Gachibowli" to="Kokapet" />
          </p>
          <p className="mt-1 text-table text-muted">
            Budget and 3 BHK carried forward. Nothing to re-ask.
          </p>
        </div>
      </section>

      <section className="flex items-center justify-center bg-[#f7f8fc] px-6 py-12 sm:px-10">
        <div className="w-full max-w-[410px] space-y-6">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-md border border-line bg-canvas p-0.5">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={cx(
                  "rounded px-3 py-1.5 text-label font-medium",
                  mode === "login"
                    ? "bg-surface text-ink"
                    : "text-muted hover:text-ink"
                )}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={cx(
                  "rounded px-3 py-1.5 text-label font-medium",
                  mode === "register"
                    ? "bg-surface text-ink"
                    : "text-muted hover:text-ink"
                )}
              >
                Create Workspace
              </button>
            </div>
            <StatusPill label="DB" status={health?.database.status || "unreachable"} />
          </div>

          <div>
            <h2 className="text-page font-semibold tracking-tight text-ink">
              {mode === "login" ? "Sign in" : "Create workspace"}
            </h2>
            <p className="mt-1 text-table text-muted">
              {mode === "login"
                ? "Sign in with your workspace slug and account."
                : "Register an isolated multi-tenant real estate workspace."}
            </p>
          </div>

          {error ? <ErrorState message={error} /> : null}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "register" ? (
              <>
                <label className="block">
                  <span className="mb-1 block text-table font-medium text-ink">
                    Organization name
                  </span>
                  <input
                    className="field"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="e.g. Skyline Homes Hyderabad"
                    required
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-table font-medium text-ink">
                    Full name
                  </span>
                  <input
                    className="field"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Aarav Mehta"
                    required
                  />
                </label>
              </>
            ) : (
              <label className="block">
                <span className="mb-1 block text-table font-medium text-ink">
                  Workspace slug
                </span>
                <input
                  className="field"
                  type="text"
                  autoComplete="organization"
                  value={workspaceSlug}
                  onChange={(e) => setWorkspaceSlug(e.target.value)}
                  placeholder="e.g. urbannest-realty-demo"
                  required
                />
              </label>
            )}

            <label className="block">
              <span className="mb-1 block text-table font-medium text-ink">
                Email address
              </span>
              <input
                className="field"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
              />
            </label>

            <div>
              <label htmlFor="login-password" className="mb-1 block text-table font-medium text-ink">
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  className="field pr-11"
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "At least 8 characters" : "Enter password"}
                  required
                />
                <IconButton
                  label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-0 top-0"
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </IconButton>
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={submitting}
            >
              {submitting
                ? "Please wait…"
                : mode === "login"
                  ? "Sign In"
                  : "Create Workspace"}
            </Button>
          </form>

          <div className="rounded-xl border border-line bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 text-label">
                <p className="font-semibold text-ink">Explore the demo workspace</p>
                <p className="mt-1 text-muted">Open the sample real-estate workspace with fictional buyer data.</p>
              </div>
              <Button size="sm" onClick={signInWithDemo} disabled={submitting}>
                {submitting ? "Opening…" : "Try demo"}
              </Button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
