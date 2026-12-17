"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Brain,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { AppShell } from "@/components/layout/AppShell";
import { MemoryEvidencePanel } from "@/components/memory/MemoryEvidencePanel";
import { ChangeLine } from "@/components/memory/RequirementThread";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  InputField,
  LoadingSkeleton,
  PageHeader,
  SafeRichText,
  StatusBadge,
  type Column,
} from "@/components/ui/core";
import { ConfirmationDialog, useAction } from "@/components/ui/overlay";
import { apiFetch } from "@/lib/api";
import {
  genericStatusTone,
  mapMemoryFacts,
  mapRequirementHistory,
} from "@/lib/mappers";
import type {
  CompareResult,
  Lead,
  MemoryOperationLog,
  TimelineData,
} from "@/lib/types";
import { humanize } from "@/lib/utils";
import { cx, dayTime } from "@/lib/utils/format";

function MemoryWorkspace() {
  const params = useSearchParams();
  const initialLeadId = params.get("leadId") || params.get("lead");
  const { user, health } = useAuth();
  const act = useAction();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [selectedLeadId, setSelectedLeadId] = useState<string>(initialLeadId || "");
  const [timeline, setTimeline] = useState<TimelineData | null>(null);
  const [globalOps, setGlobalOps] = useState<MemoryOperationLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [retainText, setRetainText] = useState("");
  const [recallQuery, setRecallQuery] = useState(
    "budget changes, location, visit plans, and channel preference"
  );
  const [recallOut, setRecallOut] = useState<string | null>(null);
  const [reflectOut, setReflectOut] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState("");
  const [compareMsg, setCompareMsg] = useState(
    "Can you share available properties for my updated requirements?"
  );
  const [compareRes, setCompareRes] = useState<CompareResult | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);

  const loadLeads = useCallback(async () => {
    try {
      const [leadRes, opsRes] = await Promise.all([
        apiFetch<{ items: Lead[] }>("/api/v1/leads?page_size=100"),
        apiFetch<MemoryOperationLog[]>("/api/v1/memory/operations?limit=25"),
      ]);
      setLeads(leadRes.items);
      setGlobalOps(opsRes);
      if (leadRes.items.length > 0) {
        setSelectedLeadId((prev) => {
          if (prev) return prev;
          const priya = leadRes.items.find((l) =>
            l.full_name.toLowerCase().includes("priya")
          );
          return priya ? priya.id : leadRes.items[0].id;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load prospects.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTimeline = useCallback(async (lid: string) => {
    if (!lid) return;
    setError(null);
    try {
      const data = await apiFetch<TimelineData>(
        `/api/v1/memory/leads/${lid}/timeline`
      );
      setTimeline(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load memory timeline."
      );
    }
  }, []);

  useEffect(() => {
    if (user) void loadLeads();
  }, [user, loadLeads]);

  useEffect(() => {
    if (user && selectedLeadId) void loadTimeline(selectedLeadId);
  }, [user, selectedLeadId, loadTimeline]);

  async function runRetain(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLeadId || !retainText.trim()) return;
    setBusyAction("retain");
    try {
      const res = await apiFetch<{
        ok: boolean;
        status: string;
        error_message?: string;
      }>(`/api/v1/memory/leads/${selectedLeadId}/retain`, {
        method: "POST",
        body: JSON.stringify({
          content: retainText.trim(),
          context: "manual_sales_note",
        }),
      });
      if (res.ok) setRetainText("");
      setRecallOut(
        res.ok
          ? "Retained into Hindsight bank successfully."
          : `Honest failure (${res.status}): ${res.error_message || "unavailable"}`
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
    await act(async () => {
      await apiFetch(`/api/v1/memory/leads/${selectedLeadId}/corrections`, {
        method: "POST",
        body: JSON.stringify({
          content: correctionText.trim(),
          action: "correction",
        }),
      });
      setCorrectionText("");
      await Promise.all([loadTimeline(selectedLeadId), loadLeads()]);
    }, "Correction recorded");
    setBusyAction(null);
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
    setBusyAction("wipe");
    await act(async () => {
      await apiFetch(`/api/v1/memory/leads/${selectedLeadId}/bank`, {
        method: "DELETE",
      });
      await Promise.all([loadTimeline(selectedLeadId), loadLeads()]);
    }, "Bank deletion requested and logged");
    setBusyAction(null);
  }

  const connected = health?.hindsight.status === "connected";
  const requirementViews = timeline
    ? mapRequirementHistory(timeline.requirement_changes)
    : [];
  const memoryViews = timeline ? mapMemoryFacts(timeline.memories) : [];

  const opsColumns: Column<MemoryOperationLog>[] = [
    {
      header: "Operation",
      cell: (op) => (
        <span className="font-medium text-ink">{humanize(op.operation)}</span>
      ),
    },
    {
      header: "Status",
      cell: (op) => (
        <StatusBadge tone={genericStatusTone(op.status)}>
          {humanize(op.status)}
        </StatusBadge>
      ),
    },
    {
      header: "Bank",
      hideMobile: true,
      cell: (op) => (
        <code className="text-label text-muted">
          {op.bank_id.slice(0, 24)}…
        </code>
      ),
    },
    {
      header: "Results",
      cell: (op) => <span className="tabular-nums">{op.result_count}</span>,
    },
    {
      header: "Latency",
      cell: (op) => (
        <span className="tabular-nums">
          {op.duration_ms != null ? `${op.duration_ms} ms` : "—"}
        </span>
      ),
    },
    {
      header: "Error / Note",
      hideMobile: true,
      cell: (op) => (
        <span className="block max-w-xs truncate text-muted">
          {op.error_message || op.query_text || "—"}
        </span>
      ),
    },
    {
      header: "Time",
      hideMobile: true,
      cell: (op) => <span className="text-muted">{dayTime(op.created_at)}</span>,
    },
  ];

  return (
    <AppShell>
      <PageHeader
        title="AI Memory — Hindsight"
        description="Per-tenant, per-prospect memory banks using official hindsight-client (retain, recall, reflect)."
        actions={
          <>
            <select
              aria-label="Select prospect memory bank"
              value={selectedLeadId}
              onChange={(e) => {
                setSelectedLeadId(e.target.value);
                setCompareRes(null);
                setRecallOut(null);
                setReflectOut(null);
              }}
              className="field h-9 w-auto max-w-full min-w-0 pr-8 text-table"
            >
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name} ({l.preferred_location || "Area TBD"})
                </option>
              ))}
            </select>
            <Button
              size="sm"
              onClick={() => selectedLeadId && void loadTimeline(selectedLeadId)}
            >
              <RefreshCw className="size-3.5" aria-hidden /> Refresh
            </Button>
          </>
        }
      />

      {/* Honest Hindsight connectivity status */}
      <section
        className={cx(
          "rounded-lg border px-4 py-3",
          connected
            ? "border-memory/40 bg-memory-soft"
            : "border-amber-200 bg-amber-50"
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-body">
            {connected ? (
              <Brain className="size-4 text-memory-ink" aria-hidden />
            ) : (
              <AlertTriangle className="size-4 text-warning-ink" aria-hidden />
            )}
            <span className="font-semibold text-ink">
              Hindsight status: {humanize(health?.hindsight.status || "unknown")}
              {health?.hindsight.version ? ` v${health.hindsight.version}` : ""}
            </span>
            {health?.hindsight.endpoint ? (
              <span className="text-label text-muted">
                ({health.hindsight.endpoint})
              </span>
            ) : null}
          </div>
          {timeline ? (
            <code className="max-w-full break-all rounded border border-line bg-surface px-2 py-0.5 text-label text-muted">
              bank_id: {timeline.bank_id}
            </code>
          ) : null}
        </div>
        {!connected ? (
          <p className="mt-1.5 text-table text-warning-ink">
            {health?.hindsight.detail || "No live Hindsight instance reachable."}{" "}
            LeadMind AI never fabricates Hindsight recalls.
          </p>
        ) : null}
      </section>

      {error ? <ErrorState message={error} retry={() => void loadLeads()} /> : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Why memory matters — live dry-run comparison */}
          <Card
            title="Why memory matters"
            action={
              <span className="text-label text-muted">
                Dry-run comparison · no DB mutation · real Hindsight recall
              </span>
            }
          >
            <form
              onSubmit={runCompare}
              className="mb-4 flex flex-col gap-2 sm:flex-row"
            >
              <input
                className="field flex-1"
                value={compareMsg}
                onChange={(e) => setCompareMsg(e.target.value)}
                placeholder="Enter a returning-prospect message..."
              />
              <Button
                type="submit"
                variant="primary"
                disabled={busyAction === "compare"}
              >
                {busyAction === "compare" ? "Comparing…" : "Run Comparison"}
              </Button>
            </form>

            {compareRes ? (
              <div className="space-y-3">
                <div className="grid gap-4 md:grid-cols-2">
                  <figure className="rounded-md border-2 border-memory bg-memory-soft p-4">
                    <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-2 text-table font-semibold text-memory-ink">
                      <span>WITH MEMORY (PostgreSQL + Hindsight)</span>
                      <StatusBadge tone="memory">
                        {compareRes.memory_enabled.hindsight_recalled.length > 0
                          ? `${compareRes.memory_enabled.hindsight_recalled.length} Hindsight recalls`
                          : "Profile context"}
                      </StatusBadge>
                    </figcaption>
                    <div className="whitespace-pre-wrap text-body text-ink">
                      <SafeRichText text={compareRes.memory_enabled.reply} />
                    </div>
                    {compareRes.memory_enabled.hindsight_recalled.length > 0 ? (
                      <div className="mt-3 border-t border-memory/25 pt-2">
                        <p className="mb-1 text-label font-semibold text-memory-ink">
                          Hindsight units recalled live
                        </p>
                        <ul className="space-y-1 text-label text-ink">
                          {compareRes.memory_enabled.hindsight_recalled
                            .slice(0, 3)
                            .map((r, idx) => (
                              <li key={idx} className="truncate">
                                • {r.text}
                              </li>
                            ))}
                        </ul>
                      </div>
                    ) : null}
                  </figure>

                  <figure className="rounded-md border border-dashed border-slate-300 bg-surface p-4">
                    <figcaption className="mb-2 flex items-center justify-between gap-2 text-table font-semibold text-muted">
                      <span>WITHOUT MEMORY (Stateless Baseline)</span>
                      <StatusBadge>No context</StatusBadge>
                    </figcaption>
                    <div className="whitespace-pre-wrap text-body text-muted">
                      <SafeRichText text={compareRes.memory_disabled.reply} />
                    </div>
                  </figure>
                </div>

                {compareRes.comparison_notes.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {compareRes.comparison_notes.map((n, i) => (
                      <span
                        key={i}
                        className="rounded-md border border-accent/20 bg-accent-soft px-2.5 py-1 text-label font-medium text-accent-hover"
                      >
                        {n}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-table text-muted">
                Select Priya Nair or Arjun Rao and click Run Comparison to
                inspect the behavioral difference without mutating database
                records.
              </p>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Retain / Recall / Reflect / Correction */}
            <Card title="Hindsight Operations (Retain / Recall / Reflect)">
              <div className="space-y-4">
                <form onSubmit={runRetain} className="space-y-2">
                  <InputField
                    label="Retain new durable fact into prospect bank"
                    value={retainText}
                    onChange={(e) => setRetainText(e.target.value)}
                    placeholder="e.g. Prospect prefers east-facing units and confirmed Saturday visit."
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={busyAction === "retain" || !retainText.trim()}
                  >
                    <Plus className="size-3.5" aria-hidden /> Retain Fact
                  </Button>
                </form>

                <div className="space-y-2 border-t border-line pt-4">
                  <InputField
                    label="Recall / Reflect query"
                    value={recallQuery}
                    onChange={(e) => setRecallQuery(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      onClick={() => void runRecall()}
                      disabled={busyAction === "recall"}
                    >
                      <Search className="size-3.5" aria-hidden /> Recall
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => void runReflect()}
                      disabled={busyAction === "reflect"}
                    >
                      <Sparkles className="size-3.5" aria-hidden /> Reflect
                    </Button>
                  </div>

                  {recallOut ? (
                    <pre className="whitespace-pre-wrap rounded-md border border-line bg-canvas p-3 text-table text-ink">
                      {recallOut}
                    </pre>
                  ) : null}

                  {reflectOut ? (
                    <div className="rounded-md border border-memory/40 bg-memory-soft p-3 text-table leading-relaxed text-ink">
                      <p className="mb-1 text-label font-semibold text-memory-ink">
                        Hindsight reflection synthesis
                      </p>
                      <SafeRichText text={reflectOut} structured />
                    </div>
                  ) : null}
                </div>

                <form
                  onSubmit={runCorrection}
                  className="space-y-2 border-t border-line pt-4"
                >
                  <InputField
                    label="Record human correction (supersedes outdated memory)"
                    value={correctionText}
                    onChange={(e) => setCorrectionText(e.target.value)}
                    placeholder="e.g. Budget is ₹75 lakh, NOT ₹70 lakh."
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={busyAction === "correct" || !correctionText.trim()}
                    >
                      Save Correction
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setConfirmWipe(true)}
                    >
                      <Trash2 className="size-3.5" aria-hidden /> Delete Bank
                    </Button>
                  </div>
                </form>
              </div>
            </Card>

            {/* Prospect Memory & Evolution */}
            <Card title="Prospect Memory & Change Timeline">
              {!timeline ? (
                <EmptyState title="No prospect selected" />
              ) : (
                <div className="space-y-5">
                  <section>
                    <h3 className="mb-2 text-label font-semibold text-muted">
                      Changed Requirements (PostgreSQL Audit)
                    </h3>
                    {requirementViews.length === 0 ? (
                      <p className="text-table text-muted">
                        No requirement revisions logged yet.
                      </p>
                    ) : (
                      <ul className="divide-y divide-line">
                        {requirementViews.map((c) => (
                          <li key={c.id} className="py-2 text-table">
                            <span className="font-semibold text-ink">
                              {c.fieldLabel}:{" "}
                            </span>
                            <ChangeLine from={c.from ?? "Unset"} to={c.to} />
                            <p className="text-label text-muted">
                              {c.reason ? `${c.reason} · ` : ""}
                              {dayTime(c.at)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="border-t border-line pt-4">
                    <h3 className="mb-2 text-label font-semibold text-muted">
                      Recalled Hindsight Memories ({memoryViews.length})
                    </h3>
                    {timeline.hindsight_status !== "success" ? (
                      <p className="text-table text-warning-ink">
                        Hindsight status: {humanize(timeline.hindsight_status)}.{" "}
                        {timeline.hindsight_error || ""}
                      </p>
                    ) : (
                      <MemoryEvidencePanel memories={memoryViews} />
                    )}
                  </section>
                </div>
              )}
            </Card>
          </div>

          <Card title="Real Hindsight Operation Telemetry Log" flush>
            {globalOps.length === 0 ? (
              <EmptyState
                title="No operations logged yet"
                hint="Run Recall, Reflect, Retain, or Compare above to record real Hindsight telemetry."
              />
            ) : (
              <DataTable
                rows={globalOps}
                columns={opsColumns}
                caption="Hindsight operation telemetry log"
              />
            )}
          </Card>
        </div>
      )}

      <ConfirmationDialog
        open={confirmWipe}
        onClose={() => setConfirmWipe(false)}
        title="Delete prospect Hindsight bank?"
        body="This requests deletion of the external Hindsight memory bank for this prospect (requires admin or manager role). PostgreSQL audit records remain preserved."
        confirmLabel="Delete Bank"
        danger
        onConfirm={() => wipeBank()}
      />
    </AppShell>
  );
}

export default function MemoryPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-content p-6">
          <LoadingSkeleton rows={6} />
        </div>
      }
    >
      <MemoryWorkspace />
    </Suspense>
  );
}
