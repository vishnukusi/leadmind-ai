"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  BrainCircuit,
  GitCompare,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";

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
  SafeRichText,
} from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { Lead, MemoryOperationLog } from "@/lib/types";
import { formatDateTime, formatINR, humanize } from "@/lib/utils";

interface TimelineData {
  lead_id: string;
  prospect_name: string;
  bank_id: string;
  hindsight_status: string;
  hindsight_error: string | null;
  memories: Array<{ id: string | null; text: string; type: string; timestamp: string | null }>;
  requirement_changes: Array<{
    id: string;
    field_name: string;
    old_value: unknown;
    new_value: unknown;
    reason: string | null;
    changed_by: string;
    created_at: string;
  }>;
  annotations: Array<{
    id: string;
    action: string;
    content: string;
    synced_to_hindsight: boolean;
    sync_error: string | null;
    created_at: string;
  }>;
  operations: MemoryOperationLog[];
}

interface CompareResult {
  prospect_name: string;
  message: string;
  hindsight_status: string;
  comparison_notes: string[];
  memory_enabled: {
    reply: string;
    known_context: Record<string, unknown>;
    hindsight_recalled: Array<{ text: string }>;
    hindsight_status?: string;
    ai_mode?: string;
  };
  memory_disabled: {
    reply: string;
    known_context: Record<string, unknown>;
    ai_mode?: string;
  };
}

function MemoryWorkspace() {
  const params = useSearchParams();
  const initialLeadId = params.get("leadId");
  const { user, health } = useAuth();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [selectedLeadId, setSelectedLeadId] = useState<string>(initialLeadId || "");
  const [timeline, setTimeline] = useState<TimelineData | null>(null);
  const [globalOps, setGlobalOps] = useState<MemoryOperationLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Interactive tools
  const [retainText, setRetainText] = useState("");
  const [recallQuery, setRecallQuery] = useState("budget changes, location, visit plans, and channel preference");
  const [recallOut, setRecallOut] = useState<string | null>(null);
  const [reflectOut, setReflectOut] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState("");
  const [compareMsg, setCompareMsg] = useState(
    "Can you share available properties for my updated requirements?"
  );
  const [compareRes, setCompareRes] = useState<CompareResult | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const loadLeads = useCallback(async () => {
    try {
      const [leadRes, opsRes] = await Promise.all([
        apiFetch<{ items: Lead[] }>("/api/v1/leads?page_size=100"),
        apiFetch<MemoryOperationLog[]>("/api/v1/memory/operations?limit=25"),
      ]);
      setLeads(leadRes.items);
      setGlobalOps(opsRes);
      if (!selectedLeadId && leadRes.items.length > 0) {
        const priya = leadRes.items.find((l) => l.full_name.toLowerCase().includes("priya"));
        setSelectedLeadId(priya ? priya.id : leadRes.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load prospects.");
    } finally {
      setLoading(false);
    }
  }, [selectedLeadId]);

  const loadTimeline = useCallback(async (lid: string) => {
    if (!lid) return;
    setError(null);
    try {
      const data = await apiFetch<TimelineData>(`/api/v1/memory/leads/${lid}/timeline`);
      setTimeline(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load memory timeline.");
    }
  }, []);

  useEffect(() => {
    if (user) loadLeads();
  }, [user, loadLeads]);

  useEffect(() => {
    if (user && selectedLeadId) loadTimeline(selectedLeadId);
  }, [user, selectedLeadId, loadTimeline]);

  async function runRetain(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLeadId || !retainText.trim()) return;
    setBusyAction("retain");
    try {
      const res = await apiFetch<{ ok: boolean; status: string; error_message?: string }>(
        `/api/v1/memory/leads/${selectedLeadId}/retain`,
        {
          method: "POST",
          body: JSON.stringify({ content: retainText.trim(), context: "manual_sales_note" }),
        }
      );
      if (res.ok) setRetainText("");
      setRecallOut(
        res.ok
          ? "Retained into Hindsight bank successfully."
          : `Retain reported status '${res.status}': ${res.error_message || "unavailable"}`
      );
      await Promise.all([loadTimeline(selectedLeadId), loadLeads()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retain operation failed.");
    } finally {
      setBusyAction(null);
    }
  }

  async function runRecall() {
    if (!selectedLeadId) return;
    setBusyAction("recall");
    setError(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        status: string;
        items: Array<{ text: string }>;
        error_message?: string;
      }>(`/api/v1/memory/leads/${selectedLeadId}/recall`, {
        method: "POST",
        body: JSON.stringify({ query: recallQuery }),
      });
      setRecallOut(
        res.ok
          ? res.items.length > 0
            ? res.items.map((i) => `• ${i.text}`).join("\n")
            : "Hindsight connected, but no memories match this query yet."
          : `Honest failure (${res.status}): ${res.error_message || "Hindsight unreachable."}`
      );
      await Promise.all([loadTimeline(selectedLeadId), loadLeads()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recall operation failed.");
    } finally {
      setBusyAction(null);
    }
  }

  async function runReflect() {
    if (!selectedLeadId) return;
    setBusyAction("reflect");
    setError(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        status: string;
        reflection_text?: string;
        error_message?: string;
      }>(`/api/v1/memory/leads/${selectedLeadId}/reflect`, {
        method: "POST",
        body: JSON.stringify({ query: recallQuery }),
      });
      setReflectOut(
        res.ok
          ? res.reflection_text || "Empty reflection returned."
          : `Honest failure (${res.status}): ${res.error_message || "Hindsight unreachable."}`
      );
      await Promise.all([loadTimeline(selectedLeadId), loadLeads()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reflect operation failed.");
    } finally {
      setBusyAction(null);
    }
  }

  async function runCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLeadId || !correctionText.trim()) return;
    setBusyAction("correct");
    setError(null);
    try {
      await apiFetch(`/api/v1/memory/leads/${selectedLeadId}/corrections`, {
        method: "POST",
        body: JSON.stringify({ content: correctionText.trim(), action: "correction" }),
      });
      setCorrectionText("");
      await Promise.all([loadTimeline(selectedLeadId), loadLeads()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Correction failed.");
    } finally {
      setBusyAction(null);
    }
  }

  async function runCompare(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLeadId || !compareMsg.trim()) return;
    setBusyAction("compare");
    setError(null);
    try {
      const res = await apiFetch<CompareResult>(
        `/api/v1/conversations/leads/${selectedLeadId}/compare`,
        {
          method: "POST",
          body: JSON.stringify({ message: compareMsg.trim() }),
        }
      );
      setCompareRes(res);
      await Promise.all([loadTimeline(selectedLeadId), loadLeads()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Memory comparison failed.");
    } finally {
      setBusyAction(null);
    }
  }

  async function wipeBank() {
    if (!selectedLeadId) return;
    if (!window.confirm("Request Hindsight memory bank deletion for this prospect? An audit record will remain in PostgreSQL.")) {
      return;
    }
    setBusyAction("wipe");
    try {
      await apiFetch(`/api/v1/memory/leads/${selectedLeadId}/bank`, { method: "DELETE" });
      await Promise.all([loadTimeline(selectedLeadId), loadLeads()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bank delete failed (requires admin/manager role).");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="AI Memory — Hindsight"
        description="Per-tenant, per-prospect memory banks using official hindsight-client (retain, recall, reflect)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedLeadId}
              onChange={(e) => setSelectedLeadId(e.target.value)}
              className="max-w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-800"
            >
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name} ({l.preferred_location || "Area TBD"})
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => selectedLeadId && loadTimeline(selectedLeadId)}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
          </div>
        }
      />

      {/* Honest Hindsight connectivity status */}
      <Card
        className={`mb-5 p-4 ${
          health?.hindsight.status === "connected"
            ? "border-emerald-200 bg-emerald-50/60"
            : "border-amber-200 bg-amber-50/70"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm">
            {health?.hindsight.status === "connected" ? (
              <BrainCircuit className="h-4 w-4 text-emerald-700" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-700" />
            )}
            <span className="font-semibold text-slate-900">
              Hindsight status: {humanize(health?.hindsight.status || "unknown")}
              {health?.hindsight.version ? ` v${health.hindsight.version}` : ""}
            </span>
            {health?.hindsight.endpoint ? (
              <span className="text-xs text-slate-600">({health.hindsight.endpoint})</span>
            ) : null}
          </div>
          {timeline ? (
            <code className="max-w-full break-all rounded border border-slate-200 bg-white/80 px-2 py-0.5 text-[11px] text-slate-700">
              bank_id: {timeline.bank_id}
            </code>
          ) : null}
        </div>
        {health?.hindsight.status !== "connected" ? (
          <p className="mt-1.5 break-words text-xs text-amber-900">
            {health?.hindsight.detail || "No live Hindsight instance reachable."}{" "}
            LeadMind AI never fabricates Hindsight recalls — configure{" "}
            <code className="font-mono">HINDSIGHT_API_URL</code> /{" "}
            <code className="font-mono">HINDSIGHT_API_KEY</code> (or run{" "}
            <code className="font-mono">infrastructure/docker-compose.hindsight.yml</code>) to
            enable live vector/graph/temporal recall.
          </p>
        ) : null}
      </Card>

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      ) : null}

      {loading ? (
        <LoadingState label="Loading memory banks..." />
      ) : (
        <div className="space-y-6">
          {/* Side-by-side Memory ON vs OFF comparison */}
          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-accent" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Mandatory Comparison: Memory Enabled vs Memory Disabled
                </h2>
              </div>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                Dry-run comparison · no DB mutation · real Hindsight recall
              </span>
            </div>
            <form onSubmit={runCompare} className="mb-4 flex flex-col gap-2 sm:flex-row">
              <input
                value={compareMsg}
                onChange={(e) => setCompareMsg(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-accent focus:outline-none"
                placeholder="Enter a returning-prospect message..."
              />
              <Button type="submit" disabled={busyAction === "compare"}>
                {busyAction === "compare" ? "Comparing..." : "Run Comparison"}
              </Button>
            </form>

            {compareRes ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-emerald-900">
                        WITH MEMORY (PostgreSQL + Hindsight)
                      </span>
                      <Badge status="connected">
                        {compareRes.memory_enabled.hindsight_recalled.length > 0
                          ? `${compareRes.memory_enabled.hindsight_recalled.length} Hindsight Recalls`
                          : "Profile Context"}
                      </Badge>
                    </div>
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                      <SafeRichText text={compareRes.memory_enabled.reply} />
                    </div>
                    {compareRes.memory_enabled.hindsight_recalled.length > 0 ? (
                      <div className="mt-3 border-t border-emerald-200/80 pt-2">
                        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                          Hindsight Units Pulled Live
                        </div>
                        <ul className="space-y-1 text-[11px] text-emerald-900">
                          {compareRes.memory_enabled.hindsight_recalled.slice(0, 3).map((r, idx) => (
                            <li key={idx} className="truncate">• {r.text}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        WITHOUT MEMORY (Stateless Baseline)
                      </span>
                      <Badge status="disabled">No Context</Badge>
                    </div>
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600">
                      <SafeRichText text={compareRes.memory_disabled.reply} />
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {compareRes.comparison_notes.map((n, i) => (
                    <span
                      key={i}
                      className="rounded-lg border border-indigo-100 bg-indigo-50 px-2.5 py-1 text-xs text-indigo-900"
                    >
                      {n}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Select Priya Nair or Arjun Rao and click Run Comparison to inspect the exact
                behavioral difference without mutating database records.
              </p>
            )}
          </Card>

          {/* Retain / Recall / Reflect Tools */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">
                Hindsight Operations (Retain / Recall / Reflect)
              </h2>
              <form onSubmit={runRetain} className="space-y-2">
                <InputField
                  label="Retain new durable fact into prospect bank"
                  value={retainText}
                  onChange={(e) => setRetainText(e.target.value)}
                  placeholder="e.g. Prospect prefers east-facing units and confirmed Saturday visit."
                />
                <Button type="submit" size="sm" disabled={busyAction === "retain" || !retainText.trim()}>
                  <Plus className="h-3.5 w-3.5" /> Retain Fact
                </Button>
              </form>

              <div className="space-y-2 border-t border-slate-100 pt-4">
                <InputField
                  label="Recall / Reflect query"
                  value={recallQuery}
                  onChange={(e) => setRecallQuery(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" onClick={runRecall} disabled={busyAction === "recall"}>
                    <Search className="h-3.5 w-3.5" /> Recall
                  </Button>
                  <Button variant="secondary" size="sm" onClick={runReflect} disabled={busyAction === "reflect"}>
                    <Sparkles className="h-3.5 w-3.5" /> Reflect
                  </Button>
                </div>
                {recallOut ? (
                  <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    {recallOut}
                  </pre>
                ) : null}
                {reflectOut ? (
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 text-xs leading-relaxed text-indigo-950">
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                      Hindsight Reflection Synthesis
                    </div>
                    <SafeRichText text={reflectOut} structured />
                  </div>
                ) : null}
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-4">
                <form onSubmit={runCorrection} className="space-y-2">
                  <InputField
                    label="Record human correction (supersedes outdated memory)"
                    value={correctionText}
                    onChange={(e) => setCorrectionText(e.target.value)}
                    placeholder="e.g. Budget is ₹75 lakh, NOT ₹70 lakh."
                  />
                  <div className="flex items-center justify-between gap-2">
                    <Button type="submit" variant="secondary" size="sm" disabled={!correctionText.trim()}>
                      Save Correction
                    </Button>
                    <Button type="button" variant="danger" size="sm" onClick={wipeBank}>
                      <Trash2 className="h-3.5 w-3.5" /> Delete Bank
                    </Button>
                  </div>
                </form>
              </div>
            </Card>

            {/* Requirement Evolution + Stored Memory List */}
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                Prospect Memory & Change Timeline
              </h2>
              {!timeline ? (
                <EmptyState title="No prospect selected" description="Pick a prospect above." />
              ) : (
                <div className="space-y-4">
                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Changed Requirements (PostgreSQL Audit)
                    </h3>
                    {timeline.requirement_changes.length === 0 ? (
                      <p className="text-xs text-slate-500">No requirement revisions logged yet.</p>
                    ) : (
                      <ul className="space-y-2">
                        {timeline.requirement_changes.map((c) => (
                          <li key={c.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs">
                            <span className="font-semibold text-slate-800">{humanize(c.field_name)}:</span>{" "}
                            <span className="text-slate-600">
                              {c.field_name.includes("budget")
                                ? `${formatINR(c.old_value as number)} → ${formatINR(c.new_value as number)}`
                                : `${String(c.old_value ?? "unset")} → ${String(c.new_value ?? "unset")}`}
                            </span>
                            <div className="mt-0.5 text-[10px] text-slate-400">
                              {c.reason} · {formatDateTime(c.created_at)}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Recalled Hindsight Memories ({timeline.memories.length})
                    </h3>
                    {timeline.memories.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        {timeline.hindsight_status === "success"
                          ? "No memory units stored in this bank yet."
                          : `Hindsight status: ${humanize(timeline.hindsight_status)}. ${timeline.hindsight_error || ""}`}
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {timeline.memories.map((m, idx) => (
                          <li key={m.id || idx} className="rounded-lg border border-emerald-100 bg-emerald-50/40 p-2.5 text-xs text-slate-800">
                            {m.text}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* Operation telemetry log */}
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Real Hindsight Operation Telemetry Log
              </h2>
            </div>
            {globalOps.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No Hindsight operations logged yet. Run Recall, Reflect, or Compare above.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Operation</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Bank</th>
                      <th className="px-4 py-2.5">Results</th>
                      <th className="px-4 py-2.5">Latency</th>
                      <th className="px-4 py-2.5">Error / Note</th>
                      <th className="px-4 py-2.5">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {globalOps.map((op) => (
                      <tr key={op.id}>
                        <td className="px-4 py-2 font-medium text-slate-800">{op.operation}</td>
                        <td className="px-4 py-2">
                          <Badge status={op.status}>{humanize(op.status)}</Badge>
                        </td>
                        <td className="px-4 py-2 font-mono text-[11px] text-slate-500">
                          {op.bank_id.slice(0, 26)}…
                        </td>
                        <td className="px-4 py-2 tabular-nums">{op.result_count}</td>
                        <td className="px-4 py-2 tabular-nums">
                          {op.duration_ms != null ? `${op.duration_ms}ms` : "—"}
                        </td>
                        <td className="max-w-xs truncate px-4 py-2 text-slate-500">
                          {op.error_message || op.query_text || "—"}
                        </td>
                        <td className="px-4 py-2 text-slate-400">
                          {formatDateTime(op.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </AppShell>
  );
}

export default function MemoryPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading AI Memory..." />}>
      <MemoryWorkspace />
    </Suspense>
  );
}
