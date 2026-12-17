"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { HandoffBriefingPanel } from "@/components/handoffs/HandoffBriefingPanel";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  InputField,
  LoadingSkeleton,
  PageHeader,
  PriorityBadge,
  StatusBadge,
  Tabs,
} from "@/components/ui/core";
import { Modal, useAction } from "@/components/ui/overlay";
import { apiFetch } from "@/lib/api";
import { handoffQueueGroup, handoffStatusTone } from "@/lib/mappers";
import type { Handoff, Lead, SalesExec } from "@/lib/types";
import { humanize } from "@/lib/utils";
import { cx } from "@/lib/utils/format";

type QueueTab = "all" | "pending" | "accepted" | "completed";

export default function HandoffsPage() {
  const { user } = useAuth();
  const act = useAction();

  const [tab, setTab] = useState<QueueTab>("all");
  const [handoffs, setHandoffs] = useState<Handoff[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [execs, setExecs] = useState<SalesExec[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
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
      setSelectedId((prev) => {
        if (prev && hRes.some((h) => h.id === prev)) return prev;
        return hRes[0]?.id ?? null;
      });
      if (lRes.items[0]) {
        setManualForm((prev) =>
          prev.lead_id ? prev : { ...prev, lead_id: lRes.items[0].id }
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load handoff queue."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  async function createManual(e: React.FormEvent) {
    e.preventDefault();
    await act(async () => {
      const created = await apiFetch<Handoff>("/api/v1/handoffs", {
        method: "POST",
        body: JSON.stringify({
          ...manualForm,
          trigger_type: "manual_escalation",
        }),
      });
      setCreateOpen(false);
      setManualForm({ ...manualForm, trigger_reason: "" });
      setSelectedId(created.id);
      await load();
    }, "Escalation briefing created");
  }

  const visible =
    tab === "all"
      ? handoffs
      : handoffs.filter((h) => handoffQueueGroup(h.status) === tab);

  const selected =
    visible.find((h) => h.id === selectedId) || visible[0] || null;

  return (
    <AppShell>
      <PageHeader
        title="Human Handoff Queue"
        description="Complete salesperson briefings so prospects never repeat themselves."
        actions={
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" aria-hidden /> Manual Escalation
          </Button>
        }
      />

      <Tabs
        tabs={[
          { id: "all", label: "All", count: handoffs.length },
          {
            id: "pending",
            label: "Pending",
            count: handoffs.filter((h) => handoffQueueGroup(h.status) === "pending").length,
          },
          {
            id: "accepted",
            label: "Accepted",
            count: handoffs.filter((h) => handoffQueueGroup(h.status) === "accepted").length,
          },
          {
            id: "completed",
            label: "Resolved",
            count: handoffs.filter((h) => handoffQueueGroup(h.status) === "completed").length,
          },
        ]}
        value={tab}
        onChange={setTab}
      />

      {error ? <ErrorState message={error} retry={() => void load()} /> : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState
            title="No escalations in this queue"
            hint="Request a site visit, negotiation, or human agent in Conversations to trigger a briefing."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card flush className="overflow-hidden lg:col-span-4">
            <ul className="divide-y divide-line">
              {visible.map((h) => {
                const active = selected?.id === h.id;
                return (
                  <li key={h.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(h.id)}
                      className={cx(
                        "w-full p-4 text-left transition-colors hover:bg-canvas",
                        active && "bg-accent-soft"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-ink">
                          {h.lead_name || "Prospect"}
                        </span>
                        <PriorityBadge priority={h.priority} />
                      </div>
                      <p className="mt-1 line-clamp-2 text-table text-muted">
                        {h.trigger_reason}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2 text-label text-muted">
                        <StatusBadge tone={handoffStatusTone(h.status)}>
                          {humanize(h.status)}
                        </StatusBadge>
                        <span className="truncate">
                          {h.assigned_exec_name || "Unassigned"}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          <div className="lg:col-span-8">
            {selected ? (
              <HandoffBriefingPanel
                handoff={selected}
                execs={execs}
                onUpdated={(updated) =>
                  setHandoffs((prev) =>
                    prev.map((h) => (h.id === updated.id ? updated : h))
                  )
                }
              />
            ) : null}
          </div>
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Manual Escalation"
      >
        <form onSubmit={createManual} className="space-y-3.5">
          <label className="block">
            <span className="mb-1 block text-table font-medium text-ink">
              Prospect
            </span>
            <select
              className="field"
              value={manualForm.lead_id}
              onChange={(e) =>
                setManualForm({ ...manualForm, lead_id: e.target.value })
              }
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
            onChange={(e) =>
              setManualForm({ ...manualForm, trigger_reason: e.target.value })
            }
            required
          />
          <label className="block">
            <span className="mb-1 block text-table font-medium text-ink">
              Priority
            </span>
            <select
              className="field"
              value={manualForm.priority}
              onChange={(e) =>
                setManualForm({ ...manualForm, priority: e.target.value })
              }
            >
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">
              Create Briefing
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
