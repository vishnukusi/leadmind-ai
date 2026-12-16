"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, UserCheck } from "lucide-react";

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
  Modal,
  PageHeader,
  SafeRichText,
} from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { Handoff, Lead, SalesExec } from "@/lib/types";
import { formatDateTime, formatINR, humanize } from "@/lib/utils";

export default function HandoffsPage() {
  const { user } = useAuth();
  const [handoffs, setHandoffs] = useState<Handoff[]>([]);
  const [selected, setSelected] = useState<Handoff | null>(null);
  const [execs, setExecs] = useState<SalesExec[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    lead_id: "",
    trigger_reason: "",
    priority: "high",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hRes, eRes, lRes] = await Promise.all([
        apiFetch<Handoff[]>("/api/v1/handoffs"),
        apiFetch<SalesExec[]>("/api/v1/leads/executives"),
        apiFetch<{ items: Lead[] }>("/api/v1/leads?page_size=100"),
      ]);
      setHandoffs(hRes);
      setExecs(eRes);
      setLeads(lRes.items);
      if (hRes.length > 0) {
        const nextSel = selected ? hRes.find((x) => x.id === selected.id) || hRes[0] : hRes[0];
        setSelected(nextSel);
        setNotes(nextSel.executive_notes || "");
      }
      if (!manualForm.lead_id && lRes.items[0]) {
        setManualForm((prev) => ({ ...prev, lead_id: lRes.items[0].id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load handoff queue.");
    } finally {
      setLoading(false);
    }
  }, [manualForm.lead_id, selected]);

  useEffect(() => {
    if (user) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function updateSelected(patch: Record<string, unknown>) {
    if (!selected) return;
    try {
      const updated = await apiFetch<Handoff>(`/api/v1/handoffs/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setHandoffs((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
      setSelected(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
    }
  }

  async function createManual(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/handoffs", {
        method: "POST",
        body: JSON.stringify({
          ...manualForm,
          trigger_type: "manual_escalation",
        }),
      });
      setCreateOpen(false);
      setManualForm({ ...manualForm, trigger_reason: "" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not escalate lead.");
    }
  }

  const brief = (selected?.briefing_json || {}) as {
    current_requirements?: Record<string, unknown>;
    requirement_changes?: Array<{ field: string; from: unknown; to: unknown }>;
    conversation_summary?: string[];
    promises_pending?: string[];
    objections?: string[];
    relevant_memory?: Array<{ text?: string }>;
    site_visit_status?: string;
    recommended_next_action?: string;
    escalation_reason?: string;
  };

  return (
    <AppShell>
      <PageHeader
        title="Human Handoff Queue"
        description="Complete salesperson briefings so prospects never repeat themselves."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Manual Escalation
          </Button>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}

      {loading ? (
        <LoadingState label="Loading handoff queue..." />
      ) : handoffs.length === 0 ? (
        <EmptyState
          title="No escalations in queue"
          description="Request a site visit, negotiation, or human agent in Conversations to trigger a briefing."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Queue */}
          <Card className="divide-y divide-slate-100 overflow-hidden lg:col-span-4">
            {handoffs.map((h) => (
              <button
                key={h.id}
                onClick={() => {
                  setSelected(h);
                  setNotes(h.executive_notes || "");
                }}
                className={`w-full p-4 text-left transition-colors hover:bg-slate-50 ${
                  selected?.id === h.id ? "bg-indigo-50/70" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{h.lead_name}</span>
                  <Badge status={h.priority}>{humanize(h.priority)}</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-600 line-clamp-2">{h.trigger_reason}</p>
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                  <Badge status={h.status}>{humanize(h.status)}</Badge>
                  <span>{h.assigned_exec_name || "Unassigned"}</span>
                </div>
              </button>
            ))}
          </Card>

          {/* Briefing Panel */}
          <Card className="p-6 lg:col-span-8">
            {selected ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <UserCheck className="h-4 w-4 text-accent" />
                      <h2 className="text-base font-semibold text-slate-900">
                        Salesperson Briefing — {selected.lead_name}
                      </h2>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Trigger: {humanize(selected.trigger_type)} · Created{" "}
                      {formatDateTime(selected.created_at)}
                    </p>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <select
                      value={selected.assigned_exec_id || ""}
                      onChange={(e) =>
                        updateSelected({ assigned_exec_id: e.target.value || null, status: "assigned" })
                      }
                      className="max-w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="">Assign executive...</option>
                      {execs.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.display_name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={selected.status}
                      onChange={(e) => updateSelected({ status: e.target.value })}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      {["open", "assigned", "in_progress", "resolved"].map((s) => (
                        <option key={s} value={s}>
                          {humanize(s)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 text-sm text-indigo-950">
                  <div className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                    Recommended Next Action
                  </div>
                  <div className="mt-1">
                    <SafeRichText text={brief.recommended_next_action || selected.trigger_reason} />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5 text-xs">
                    <div className="mb-2 font-semibold text-slate-800">Current Requirements</div>
                    <dl className="space-y-1">
                      {Object.entries(brief.current_requirements || {}).map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-2">
                          <dt className="shrink-0 whitespace-nowrap text-slate-500">{humanize(k)}</dt>
                          <dd className="text-right font-medium text-slate-800">
                            {Array.isArray(v) ? v.join(", ") || "—" : String(v ?? "—")}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5">
                      <div className="mb-1.5 font-semibold text-slate-800">Pending Promises</div>
                      {(brief.promises_pending || []).length === 0 ? (
                        <p className="text-slate-500">None recorded.</p>
                      ) : (
                        <ul className="list-disc space-y-1 pl-4 text-slate-700">
                          {brief.promises_pending?.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5">
                      <div className="mb-1 font-semibold text-slate-800">Site Visit Status</div>
                      <p className="text-slate-700">{brief.site_visit_status || "Not scheduled"}</p>
                    </div>
                  </div>
                </div>

                {(brief.requirement_changes || []).length > 0 ? (
                  <div className="rounded-lg border border-amber-200/80 bg-amber-50/50 p-3.5 text-xs">
                    <div className="mb-1.5 font-semibold text-amber-950">
                      Requirement Changes (Evolution Preserved)
                    </div>
                    <ul className="space-y-1 text-amber-900">
                      {brief.requirement_changes?.slice(0, 6).map((ch, idx) => (
                        <li key={idx}>
                          <span className="font-medium">{humanize(ch.field)}:</span>{" "}
                          {ch.field.includes("budget")
                            ? `${formatINR(ch.from as number)} → ${formatINR(ch.to as number)}`
                            : `${String(ch.from ?? "unset")} → ${String(ch.to ?? "unset")}`}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {(brief.relevant_memory || []).length > 0 ? (
                  <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-3.5 text-xs">
                    <div className="mb-1.5 font-semibold text-emerald-950">
                      Recalled Hindsight Memory ({brief.relevant_memory?.length})
                    </div>
                    <ul className="space-y-1 text-emerald-900">
                      {brief.relevant_memory?.slice(0, 4).map((m, idx) => (
                        <li key={idx}>• {m.text || ""}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {(brief.conversation_summary || []).length > 0 ? (
                  <div>
                    <div className="mb-1.5 text-xs font-semibold text-slate-800">
                      Recent Conversation Summary
                    </div>
                    <div className="space-y-1 rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700">
                      {brief.conversation_summary?.map((line, i) => (
                        <div key={i}>
                          <SafeRichText text={line} />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="border-t border-slate-100 pt-4">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Salesperson Notes
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Record negotiation notes, confirmed visit slot, or customer feedback..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-accent focus:outline-none"
                  />
                  <div className="mt-2 flex justify-end">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => updateSelected({ executive_notes: notes })}
                    >
                      Save Notes
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}
          </Card>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Manual Escalation">
        <form onSubmit={createManual} className="space-y-3.5">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">Prospect</span>
            <select
              value={manualForm.lead_id}
              onChange={(e) => setManualForm({ ...manualForm, lead_id: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name}
                </option>
              ))}
            </select>
          </label>
          <InputField
            label="Reason for escalation"
            value={manualForm.trigger_reason}
            onChange={(e) => setManualForm({ ...manualForm, trigger_reason: e.target.value })}
            required
          />
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">Priority</span>
            <select
              value={manualForm.priority}
              onChange={(e) => setManualForm({ ...manualForm, priority: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Briefing</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
