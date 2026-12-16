"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, BrainCircuit, History, MessageSquareText, Save } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/components/auth-provider";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  InputField,
  LoadingState,
  PageHeader,
} from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { LeadDetail, PropertyMatch, SalesExec } from "@/lib/types";
import { formatDateTime, formatINR, humanize, LEAD_STATUS_OPTIONS } from "@/lib/utils";

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [lead, setLead] = useState<LeadDetail | null>(null);
  const [matches, setMatches] = useState<PropertyMatch[]>([]);
  const [execs, setExecs] = useState<SalesExec[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [edit, setEdit] = useState({
    status: "",
    priority: "",
    preferred_location: "",
    bedrooms: "",
    budget_lakhs: "",
    purchase_timeline: "",
    site_visit_interest: "",
    assigned_exec_id: "",
    change_reason: "",
    opted_out: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, matchRes, execRes] = await Promise.all([
        apiFetch<LeadDetail>(`/api/v1/leads/${id}`),
        apiFetch<PropertyMatch[]>(`/api/v1/properties/match/${id}?limit=4`),
        apiFetch<SalesExec[]>("/api/v1/leads/executives"),
      ]);
      setLead(detail);
      setMatches(matchRes);
      setExecs(execRes);
      setEdit({
        status: detail.status,
        priority: detail.priority,
        preferred_location: detail.preferred_location || "",
        bedrooms: detail.bedrooms ? String(detail.bedrooms) : "",
        budget_lakhs: detail.budget_max_inr ? String(detail.budget_max_inr / 100_000) : "",
        purchase_timeline: detail.purchase_timeline || "",
        site_visit_interest: detail.site_visit_interest || "",
        assigned_exec_id: detail.assigned_exec_id || "",
        change_reason: "",
        opted_out: detail.opted_out,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load lead.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (user && id) load();
  }, [user, id, load]);

  async function saveChanges(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/v1/leads/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: edit.status,
          priority: edit.priority,
          preferred_location: edit.preferred_location || null,
          bedrooms: edit.bedrooms ? Number(edit.bedrooms) : null,
          budget_max_inr: edit.budget_lakhs ? Math.round(Number(edit.budget_lakhs) * 100_000) : null,
          purchase_timeline: edit.purchase_timeline || null,
          site_visit_interest: edit.site_visit_interest || null,
          assigned_exec_id: edit.assigned_exec_id || null,
          opted_out: edit.opted_out,
          change_reason: edit.change_reason || "Updated from Lead Detail",
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  async function startConversation() {
    try {
      const conv = await apiFetch<{ id: string }>("/api/v1/conversations", {
        method: "POST",
        body: JSON.stringify({ lead_id: id, channel: "simulated" }),
      });
      router.push(`/conversations?id=${conv.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start conversation.");
    }
  }

  return (
    <AppShell>
      <div className="mb-3">
        <Link
          href="/leads"
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Leads
        </Link>
      </div>

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}

      {loading || !lead ? (
        <LoadingState label="Loading prospect record..." />
      ) : (
        <>
          <PageHeader
            title={lead.full_name}
            description={`Bank ID: ${lead.memory_bank_id} · Score ${lead.qualification_score}/100`}
            actions={
              <>
                <Link href={`/memory?leadId=${lead.id}`}>
                  <Button variant="secondary" size="sm">
                    <BrainCircuit className="h-3.5 w-3.5" /> AI Memory
                  </Button>
                </Link>
                <Button size="sm" onClick={startConversation}>
                  <MessageSquareText className="h-3.5 w-3.5" /> New Conversation
                </Button>
              </>
            }
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Edit structured requirements */}
            <Card className="p-5 lg:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Authoritative Requirements (PostgreSQL)
                </h2>
                <div className="flex items-center gap-2">
                  <Badge status={lead.status}>{humanize(lead.status)}</Badge>
                  {lead.opted_out ? <Badge status="urgent">Opted Out</Badge> : null}
                </div>
              </div>
              <form onSubmit={saveChanges} className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-700">Stage</span>
                    <select
                      value={edit.status}
                      onChange={(e) => setEdit({ ...edit, status: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      {LEAD_STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {humanize(s)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-700">Priority</span>
                    <select
                      value={edit.priority}
                      onChange={(e) => setEdit({ ...edit, priority: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      {["low", "medium", "high", "urgent"].map((p) => (
                        <option key={p} value={p}>
                          {humanize(p)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-700">Executive</span>
                    <select
                      value={edit.assigned_exec_id}
                      onChange={(e) => setEdit({ ...edit, assigned_exec_id: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">Unassigned</option>
                      {execs.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.display_name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <InputField
                    label="Preferred location"
                    value={edit.preferred_location}
                    onChange={(e) => setEdit({ ...edit, preferred_location: e.target.value })}
                  />
                  <InputField
                    label="Bedrooms"
                    type="number"
                    value={edit.bedrooms}
                    onChange={(e) => setEdit({ ...edit, bedrooms: e.target.value })}
                  />
                  <InputField
                    label="Max budget (₹ Lakhs)"
                    type="number"
                    step="0.5"
                    value={edit.budget_lakhs}
                    onChange={(e) => setEdit({ ...edit, budget_lakhs: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <InputField
                    label="Purchase timeline"
                    value={edit.purchase_timeline}
                    onChange={(e) => setEdit({ ...edit, purchase_timeline: e.target.value })}
                  />
                  <InputField
                    label="Site visit status"
                    value={edit.site_visit_interest}
                    onChange={(e) => setEdit({ ...edit, site_visit_interest: e.target.value })}
                  />
                </div>

                <InputField
                  label="Reason for change (saved to immutable history)"
                  value={edit.change_reason}
                  onChange={(e) => setEdit({ ...edit, change_reason: e.target.value })}
                  placeholder="e.g. Prospect shifted location from Gachibowli to Kokapet"
                />

                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={edit.opted_out}
                    onChange={(e) => setEdit({ ...edit, opted_out: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  <span>Opted out of automated follow-ups</span>
                </label>

                <Button type="submit" disabled={saving}>
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Saving..." : "Save Changes & Record History"}
                </Button>
              </form>
            </Card>

            {/* Matched Properties */}
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Property Matches</h2>
                <Link
                  href={`/properties?leadId=${lead.id}`}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Open Matcher
                </Link>
              </div>
              <div className="space-y-3">
                {matches.map((m) => (
                  <div key={m.property.id} className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">{m.property.name}</span>
                      <Badge status={m.match_type}>{humanize(m.match_type)}</Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {m.property.location} · {m.property.configuration} ·{" "}
                      {formatINR(m.property.price_min_inr)}–{formatINR(m.property.price_max_inr)}
                    </p>
                    <p className="mt-1 text-[11px] text-emerald-700">{m.reasons[0]}</p>
                    {m.concerns[0] ? (
                      <p className="mt-0.5 text-[11px] text-amber-700">{m.concerns[0]}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Requirement Evolution History */}
          <Card className="mt-6 p-5">
            <div className="mb-3 flex items-center gap-2">
              <History className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-slate-900">
                Requirement Evolution History (Never Overwritten)
              </h2>
            </div>
            {lead.requirement_history.length === 0 ? (
              <EmptyState
                title="No changes recorded yet"
                description="When a prospect revises their budget, area, or visit plan, every change is logged here."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {lead.requirement_history.map((h) => (
                  <div key={h.id} className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center">
                    <div>
                      <span className="text-xs font-semibold text-slate-800">
                        {humanize(h.field_name)}
                      </span>
                      <span className="mx-2 text-xs text-slate-400">
                        {h.field_name.includes("budget")
                          ? `${formatINR(h.old_value as number)} → ${formatINR(h.new_value as number)}`
                          : `${JSON.stringify(h.old_value)} → ${JSON.stringify(h.new_value)}`}
                      </span>
                      {h.reason ? (
                        <p className="text-[11px] text-slate-500">{h.reason}</p>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {h.changed_by} · {formatDateTime(h.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </AppShell>
  );
}
