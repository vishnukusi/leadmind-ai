"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Brain, MessageSquareText, Save } from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { AppShell } from "@/components/layout/AppShell";
import { ChangeLine, RequirementThread } from "@/components/memory/RequirementThread";
import { PropertyMatchCard } from "@/components/properties/PropertyMatchCard";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  InputField,
  LeadStatusBadge,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
  Timeline,
  buttonClass,
} from "@/components/ui/core";
import { useAction } from "@/components/ui/overlay";
import { apiFetch } from "@/lib/api";
import { leadStatusLabel, mapRequirementHistory } from "@/lib/mappers";
import type { LeadDetail, PropertyMatch, SalesExec } from "@/lib/types";
import { humanize, LEAD_STATUS_OPTIONS } from "@/lib/utils";
import { dayTime } from "@/lib/utils/format";

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const act = useAction();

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
        budget_lakhs: detail.budget_max_inr
          ? String(detail.budget_max_inr / 100_000)
          : "",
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
    if (user && id) void load();
  }, [user, id, load]);

  async function saveChanges(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    await act(async () => {
      await apiFetch(`/api/v1/leads/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: edit.status,
          priority: edit.priority,
          preferred_location: edit.preferred_location || null,
          bedrooms: edit.bedrooms ? Number(edit.bedrooms) : null,
          budget_max_inr: edit.budget_lakhs
            ? Math.round(Number(edit.budget_lakhs) * 100_000)
            : null,
          purchase_timeline: edit.purchase_timeline || null,
          site_visit_interest: edit.site_visit_interest || null,
          assigned_exec_id: edit.assigned_exec_id || null,
          opted_out: edit.opted_out,
          change_reason: edit.change_reason || "Updated from Lead Detail",
        }),
      });
      await load();
    }, "Requirements updated and history recorded");
    setSaving(false);
  }

  async function startConversation() {
    await act(async () => {
      const conv = await apiFetch<{ id: string }>("/api/v1/conversations", {
        method: "POST",
        body: JSON.stringify({ lead_id: id, channel: "simulated" }),
      });
      router.push(`/conversations?id=${conv.id}`);
    }, "Conversation started");
  }

  const historyViews = lead
    ? mapRequirementHistory(lead.requirement_history || [])
    : [];

  return (
    <AppShell>
      <div>
        <Link
          href="/leads"
          className="inline-flex items-center gap-1.5 text-table text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to leads
        </Link>
      </div>

      {error ? <ErrorState message={error} retry={() => void load()} /> : null}

      {loading || !lead ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          <PageHeader
            title={lead.full_name}
            description={`Qualification score ${lead.qualification_score}/100 · ${lead.source_name || "Manual entry"}`}
            actions={
              <>
                <Link
                  href={`/memory?leadId=${lead.id}`}
                  className={buttonClass("secondary")}
                >
                  <Brain className="size-4" aria-hidden /> AI Memory
                </Link>
                <Button variant="primary" onClick={() => void startConversation()}>
                  <MessageSquareText className="size-4" aria-hidden /> New Conversation
                </Button>
              </>
            }
          />

          <p className="text-label text-muted">
            Hindsight bank:{" "}
            <code className="break-all rounded border border-line bg-surface px-2 py-0.5 text-ink">
              {lead.memory_bank_id}
            </code>
          </p>

          <RequirementThread
            lead={lead}
            history={historyViews}
            fields={["location", "bedrooms", "budget", "propertyType", "timeline"]}
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card
              title="Authoritative Requirements (PostgreSQL)"
              className="lg:col-span-2"
              action={
                <span className="flex flex-wrap gap-1.5">
                  <LeadStatusBadge status={lead.status} />
                  {lead.opted_out ? (
                    <StatusBadge tone="danger">Opted Out</StatusBadge>
                  ) : null}
                </span>
              }
            >
              <form onSubmit={saveChanges} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="mb-1 block text-table font-medium text-ink">
                      Stage
                    </span>
                    <select
                      className="field"
                      value={edit.status}
                      onChange={(e) => setEdit({ ...edit, status: e.target.value })}
                    >
                      {LEAD_STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {leadStatusLabel(s)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-table font-medium text-ink">
                      Priority
                    </span>
                    <select
                      className="field"
                      value={edit.priority}
                      onChange={(e) =>
                        setEdit({ ...edit, priority: e.target.value })
                      }
                    >
                      {["low", "medium", "high", "urgent"].map((p) => (
                        <option key={p} value={p}>
                          {humanize(p)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-table font-medium text-ink">
                      Executive
                    </span>
                    <select
                      className="field"
                      value={edit.assigned_exec_id}
                      onChange={(e) =>
                        setEdit({ ...edit, assigned_exec_id: e.target.value })
                      }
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
                    onChange={(e) =>
                      setEdit({ ...edit, preferred_location: e.target.value })
                    }
                  />
                  <InputField
                    label="Bedrooms"
                    type="number"
                    min={1}
                    max={10}
                    value={edit.bedrooms}
                    onChange={(e) =>
                      setEdit({ ...edit, bedrooms: e.target.value })
                    }
                  />
                  <InputField
                    label="Max budget (₹ Lakhs)"
                    type="number"
                    step="0.5"
                    value={edit.budget_lakhs}
                    onChange={(e) =>
                      setEdit({ ...edit, budget_lakhs: e.target.value })
                    }
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <InputField
                    label="Purchase timeline"
                    value={edit.purchase_timeline}
                    onChange={(e) =>
                      setEdit({ ...edit, purchase_timeline: e.target.value })
                    }
                  />
                  <InputField
                    label="Site visit status"
                    value={edit.site_visit_interest}
                    onChange={(e) =>
                      setEdit({ ...edit, site_visit_interest: e.target.value })
                    }
                  />
                </div>

                <InputField
                  label="Reason for change (saved to immutable history)"
                  value={edit.change_reason}
                  onChange={(e) =>
                    setEdit({ ...edit, change_reason: e.target.value })
                  }
                  placeholder="e.g. Prospect shifted location from Gachibowli to Kokapet"
                />

                <label className="flex items-center gap-2 text-table text-ink">
                  <input
                    type="checkbox"
                    checked={edit.opted_out}
                    onChange={(e) =>
                      setEdit({ ...edit, opted_out: e.target.checked })
                    }
                    className="size-4 rounded border-line text-accent"
                  />
                  <span>Opted out of automated follow-ups</span>
                </label>

                <Button type="submit" variant="primary" disabled={saving}>
                  <Save className="size-4" aria-hidden />
                  {saving ? "Saving…" : "Save Changes & Record History"}
                </Button>
              </form>
            </Card>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-section font-semibold text-ink">
                  Property Matches
                </h2>
                <Link
                  href={`/properties?leadId=${lead.id}`}
                  className="link text-table"
                >
                  Open matcher
                </Link>
              </div>
              {matches.length === 0 ? (
                <Card>
                  <EmptyState title="No matches yet" />
                </Card>
              ) : (
                matches.slice(0, 3).map((m) => (
                  <PropertyMatchCard key={m.property.id} match={m} lead={lead} />
                ))
              )}
            </div>
          </div>

          <Card title="Requirement Evolution History (Never Overwritten)">
            {historyViews.length === 0 ? (
              <EmptyState
                title="No changes recorded yet"
                hint="When a prospect revises their budget, area, or visit plan, every change is preserved here."
              />
            ) : (
              <Timeline
                items={historyViews.map((h) => ({
                  id: h.id,
                  memory: true,
                  meta: `${h.changedBy} · ${dayTime(h.at)}${h.reason ? ` · ${h.reason}` : ""}`,
                  title: (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">
                        {h.fieldLabel}:
                      </span>
                      <ChangeLine from={h.from ?? "Unset"} to={h.to} />
                    </span>
                  ),
                }))}
              />
            )}
          </Card>
        </>
      )}
    </AppShell>
  );
}
