"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Save, Shield } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/components/auth-provider";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  InputField,
  LoadingState,
  PageHeader,
} from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { SalesExec } from "@/lib/types";
import { humanize } from "@/lib/utils";

interface SettingsSummary {
  organization: { name: string; slug: string; city: string; country: string; is_demo: boolean };
  policy: {
    followup_min_hours_between_contacts: number;
    followup_max_per_week: number;
    auto_handoff_on_visit: boolean;
    require_approval_for_outbound: boolean;
  };
  integrations: {
    hindsight: { enabled: boolean; status: string; endpoint: string | null; error_message: string | null };
    llm: { provider: string; model: string; configured: boolean; deterministic_fallback_enabled: boolean };
    messaging: { simulated_enabled: boolean; whatsapp_enabled: boolean; whatsapp_configured: boolean };
  };
}

export default function SettingsPage() {
  const { user, health, refreshHealth } = useAuth();
  const [summary, setSummary] = useState<SettingsSummary | null>(null);
  const [execs, setExecs] = useState<SalesExec[]>([]);
  const [minHours, setMinHours] = useState("24");
  const [maxPerWeek, setMaxPerWeek] = useState("3");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, ex] = await Promise.all([
        apiFetch<SettingsSummary>("/api/v1/settings"),
        apiFetch<SalesExec[]>("/api/v1/leads/executives"),
      ]);
      setSummary(s);
      setExecs(ex);
      setMinHours(String(s.policy.followup_min_hours_between_contacts));
      setMaxPerWeek(String(s.policy.followup_max_per_week));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings.");
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  async function savePolicy(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await apiFetch("/api/v1/settings/policy", {
        method: "PATCH",
        body: JSON.stringify({
          followup_min_hours_between_contacts: Number(minHours),
          followup_max_per_week: Number(maxPerWeek),
        }),
      });
      setNotice("Contact policy saved to PostgreSQL.");
      await Promise.all([load(), refreshHealth()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Requires admin/manager role.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Settings & Integrations"
        description="Contact-frequency policies, live integration health, and UrbanNest Realty team roster."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          {notice}
        </div>
      ) : null}

      {!summary ? (
        <LoadingState label="Loading workspace settings..." />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-slate-900">
              Integration Connectivity (Live)
            </h2>
            <div className="space-y-3 text-xs">
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Hindsight Memory (Vectorize)</span>
                  <Badge status={summary.integrations.hindsight.status}>
                    {humanize(summary.integrations.hindsight.status)}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-500">
                  Endpoint: {summary.integrations.hindsight.endpoint || "Unconfigured"}
                  {health?.hindsight.version ? ` · v${health.hindsight.version}` : ""}
                </p>
                {summary.integrations.hindsight.error_message ? (
                  <p className="mt-1 text-amber-700">{summary.integrations.hindsight.error_message}</p>
                ) : null}
              </div>

              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">LLM Provider</span>
                  <Badge status={summary.integrations.llm.configured ? "configured" : "unconfigured"}>
                    {summary.integrations.llm.configured ? "Configured" : "Fallback Mode"}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-500">
                  {summary.integrations.llm.provider} · {summary.integrations.llm.model}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Deterministic fallback:{" "}
                  <strong className={summary.integrations.llm.deterministic_fallback_enabled ? "text-amber-700" : "text-emerald-700"}>
                    {summary.integrations.llm.deterministic_fallback_enabled
                      ? "Enabled (offline/dev fallback allowed)"
                      : "Disabled (strict live LLM mode)"}
                  </strong>
                </p>
              </div>

              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Workspace Identifier</span>
                  <code className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 border border-slate-200">
                    {summary.organization.slug}
                  </code>
                </div>
                <p className="mt-1 text-slate-500">
                  Use this workspace slug when signing in to isolate accounts per organization.
                </p>
              </div>

              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">WhatsApp Business Cloud API</span>
                  <Badge status={summary.integrations.messaging.whatsapp_configured ? "configured" : "disabled"}>
                    {summary.integrations.messaging.whatsapp_configured ? "Configured" : "Simulated Only"}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-500">
                  Official Meta webhook signature verification enabled. Simulated channel ready standalone.
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="mb-4 text-sm font-semibold text-slate-900">
              Follow-up Frequency Policy
            </h2>
            <form onSubmit={savePolicy} className="space-y-4">
              <InputField
                label="Minimum hours between automated contacts"
                type="number"
                min={1}
                max={336}
                value={minHours}
                onChange={(e) => setMinHours(e.target.value)}
              />
              <InputField
                label="Maximum automated follow-ups per week"
                type="number"
                min={1}
                max={20}
                value={maxPerWeek}
                onChange={(e) => setMaxPerWeek(e.target.value)}
              />
              <Button type="submit" disabled={saving}>
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving..." : "Save Policy"}
              </Button>
            </form>
            <div className="mt-5 flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>
                Band AI Desktop multi-agent development workflow is documented in{" "}
                <code className="font-mono">docs/DEVELOPMENT_GUIDE.md</code>.
              </span>
            </div>
          </Card>

          <Card className="p-5 lg:col-span-2">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Sales Executives ({execs.length})
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {execs.map((ex) => (
                <div key={ex.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
                  <div className="font-semibold text-slate-900">{ex.display_name}</div>
                  <div className="text-slate-500">{ex.territory}</div>
                  <div className="mt-1.5 text-slate-600">
                    Active leads: <strong>{ex.active_lead_count}</strong> / {ex.max_active_leads}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
