"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Save, Shield } from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  Card,
  ErrorState,
  InputField,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
} from "@/components/ui/core";
import { useAction } from "@/components/ui/overlay";
import { ApiError, apiFetch } from "@/lib/api";
import { genericStatusTone } from "@/lib/mappers";
import type { SalesExec, SettingsSummary, WhatsAppConfigSummary } from "@/lib/types";
import { humanize } from "@/lib/utils";

export default function SettingsPage() {
  const { user, health, refreshHealth } = useAuth();
  const act = useAction();

  const [summary, setSummary] = useState<SettingsSummary | null>(null);
  const [waConfig, setWaConfig] = useState<WhatsAppConfigSummary | null>(null);
  const [waRestricted, setWaRestricted] = useState(false);
  const [execs, setExecs] = useState<SalesExec[]>([]);
  const [minHours, setMinHours] = useState("24");
  const [maxPerWeek, setMaxPerWeek] = useState("3");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [s, ex] = await Promise.all([
        apiFetch<SettingsSummary>("/api/v1/settings"),
        apiFetch<SalesExec[]>("/api/v1/leads/executives"),
      ]);
      setSummary(s);
      setExecs(ex);
      setMinHours(String(s.policy.followup_min_hours_between_contacts));
      setMaxPerWeek(String(s.policy.followup_max_per_week));

      try {
        const wa = await apiFetch<WhatsAppConfigSummary>("/api/v1/settings/whatsapp");
        setWaConfig(wa);
        setWaRestricted(false);
      } catch (waErr) {
        if (waErr instanceof ApiError && waErr.status === 403) {
          setWaRestricted(true);
          setWaConfig(null);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings.");
    }
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  async function savePolicy(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    await act(async () => {
      await apiFetch("/api/v1/settings/policy", {
        method: "PATCH",
        body: JSON.stringify({
          followup_min_hours_between_contacts: Number(minHours),
          followup_max_per_week: Number(maxPerWeek),
        }),
      });
      await Promise.all([load(), refreshHealth()]);
    }, "Contact policy saved");
    setSaving(false);
  }

  return (
    <AppShell>
      <PageHeader
        title="Settings & Integrations"
        description="Contact-frequency policies, live integration health, and UrbanNest Realty team roster."
      />

      {error ? <ErrorState message={error} retry={() => void load()} /> : null}

      {!summary ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title="Integration Connectivity (Live)">
            <div className="space-y-3 text-table">
              <div className="rounded-md border border-line bg-canvas p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">
                    Hindsight Memory (Vectorize)
                  </span>
                  <StatusBadge
                    tone={genericStatusTone(summary.integrations.hindsight.status)}
                  >
                    {humanize(summary.integrations.hindsight.status)}
                  </StatusBadge>
                </div>
                <p className="mt-1 text-label text-muted">
                  Endpoint: {summary.integrations.hindsight.endpoint || "Unconfigured"}
                  {health?.hindsight.version ? ` · v${health.hindsight.version}` : ""}
                </p>
                {summary.integrations.hindsight.error_message ? (
                  <p className="mt-1 text-label text-warning-ink">
                    {summary.integrations.hindsight.error_message}
                  </p>
                ) : null}
              </div>

              <div className="rounded-md border border-line bg-canvas p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">LLM Provider</span>
                  <StatusBadge
                    tone={
                      summary.integrations.llm.configured ? "success" : "warning"
                    }
                  >
                    {summary.integrations.llm.configured
                      ? "Configured"
                      : "Fallback Mode"}
                  </StatusBadge>
                </div>
                <p className="mt-1 text-label text-muted">
                  {summary.integrations.llm.provider} ·{" "}
                  {summary.integrations.llm.model}
                </p>
                <p className="mt-0.5 text-label text-muted">
                  Deterministic fallback:{" "}
                  <strong
                    className={
                      summary.integrations.llm.deterministic_fallback_enabled
                        ? "text-warning-ink"
                        : "text-success"
                    }
                  >
                    {summary.integrations.llm.deterministic_fallback_enabled
                      ? "Enabled (offline/dev fallback allowed)"
                      : "Disabled (strict live LLM mode)"}
                  </strong>
                </p>
              </div>

              <div className="rounded-md border border-line bg-canvas p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">
                    Workspace Identifier
                  </span>
                  <code className="rounded border border-line bg-surface px-2 py-0.5 text-label text-ink">
                    {summary.organization.slug}
                  </code>
                </div>
                <p className="mt-1 text-label text-muted">
                  Use this workspace slug when signing in to isolate accounts per
                  organization.
                </p>
              </div>

              <div className="rounded-md border border-line bg-canvas p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">
                    WhatsApp Business Cloud API
                  </span>
                  <StatusBadge
                    tone={
                      summary.integrations.messaging.whatsapp_configured
                        ? "success"
                        : "neutral"
                    }
                  >
                    {summary.integrations.messaging.whatsapp_configured
                      ? "Configured"
                      : "Simulated Only"}
                  </StatusBadge>
                </div>
                <p className="mt-1 text-label text-muted">
                  {waRestricted
                    ? "Workspace routing details require admin or manager access."
                    : waConfig?.configured && waConfig.config
                      ? `Tenant phone_number_id: ${waConfig.config.phone_number_id}`
                      : "No tenant WhatsApp phone_number_id bound. Simulated channel runs standalone."}
                </p>
              </div>
            </div>
          </Card>

          <Card title="Follow-up Frequency Policy">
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
              <Button type="submit" variant="primary" disabled={saving}>
                <Save className="size-4" aria-hidden />
                {saving ? "Saving…" : "Save Policy"}
              </Button>
            </form>
            <div className="mt-5 flex items-start gap-2 rounded-md border border-line bg-canvas p-3 text-label text-muted">
              <Shield className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
              <span>
                Band AI Desktop workflow is documented in{" "}
                <code className="font-mono">docs/DEVELOPMENT_GUIDE.md</code>.
              </span>
            </div>
          </Card>

          <Card
            title={`Sales Executives (${execs.length})`}
            className="lg:col-span-2"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {execs.map((ex) => (
                <div
                  key={ex.id}
                  className="rounded-md border border-line bg-canvas p-3 text-table"
                >
                  <p className="font-semibold text-ink">{ex.display_name}</p>
                  <p className="text-label text-muted">{ex.territory}</p>
                  <p className="mt-1.5 text-label text-ink">
                    Active leads:{" "}
                    <strong className="tabular-nums">{ex.active_lead_count}</strong>{" "}
                    / {ex.max_active_leads}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
