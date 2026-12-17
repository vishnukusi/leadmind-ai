"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Calendar, Play, Plus } from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { FollowUpCard } from "@/components/follow-ups/FollowUpCard";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  InputField,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
  Tabs,
} from "@/components/ui/core";
import { Modal, useAction } from "@/components/ui/overlay";
import { apiFetch } from "@/lib/api";
import { genericStatusTone } from "@/lib/mappers";
import type { Appointment, FollowupTask, Lead } from "@/lib/types";
import { humanize } from "@/lib/utils";
import { dayTime } from "@/lib/utils/format";

type BucketId =
  | ""
  | "pending_approval"
  | "overdue"
  | "due_today"
  | "upcoming"
  | "completed";

const BUCKETS: { id: BucketId; label: string }[] = [
  { id: "", label: "All" },
  { id: "pending_approval", label: "Pending Approval" },
  { id: "overdue", label: "Overdue" },
  { id: "due_today", label: "Due Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
];

export default function FollowupsPage() {
  const { user } = useAuth();
  const act = useAction();

  const [bucket, setBucket] = useState<BucketId>("");
  const [tasks, setTasks] = useState<FollowupTask[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    lead_id: "",
    title: "",
    reason: "",
    suggested_message: "",
    channel: "whatsapp",
    priority: "medium",
    scheduled_for: new Date(Date.now() + 3600_000 * 4).toISOString().slice(0, 16),
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = bucket ? `?bucket=${bucket}` : "";
      const [tRes, aRes, lRes] = await Promise.all([
        apiFetch<FollowupTask[]>(`/api/v1/followups${qs}`),
        apiFetch<Appointment[]>("/api/v1/followups/appointments"),
        apiFetch<{ items: Lead[] }>("/api/v1/leads?page_size=100"),
      ]);
      setTasks(tRes);
      setAppointments(aRes);
      setLeads(lRes.items);
      if (lRes.items[0]) {
        setForm((prev) => (prev.lead_id ? prev : { ...prev, lead_id: lRes.items[0].id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load follow-ups.");
    } finally {
      setLoading(false);
    }
  }, [bucket]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  async function runDueNow() {
    setNotice(null);
    await act(async () => {
      const res = await apiFetch<{
        checked: number;
        completed: number;
        skipped_policy: number;
        failed: number;
      }>("/api/v1/followups/run-due", { method: "POST" });
      setNotice(
        `Worker ran: checked ${res.checked}, completed ${res.completed}, policy-skipped ${res.skipped_policy}, failed ${res.failed}.`
      );
      await load();
    }, "Due follow-ups processed");
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await act(async () => {
      await apiFetch("/api/v1/followups", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          scheduled_for: new Date(form.scheduled_for).toISOString(),
          requires_approval: true,
        }),
      });
      setCreateOpen(false);
      setForm({ ...form, title: "", reason: "", suggested_message: "" });
      await load();
    }, "Follow-up task scheduled");
  }

  const leadMap = new Map(leads.map((l) => [l.id, l]));

  return (
    <AppShell>
      <PageHeader
        title="Follow-up Engine"
        description="Context-driven scheduling with frequency caps, opt-out compliance, and human approval."
        actions={
          <>
            <Button onClick={() => void runDueNow()}>
              <Play className="size-3.5" aria-hidden /> Run Due Tasks
            </Button>
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" aria-hidden /> Schedule Follow-up
            </Button>
          </>
        }
      />

      <Tabs tabs={BUCKETS} value={bucket} onChange={setBucket} />

      {notice ? (
        <div
          role="status"
          className="rounded-lg border border-memory/40 bg-memory-soft px-4 py-2.5 text-table text-memory-ink"
        >
          {notice}
        </div>
      ) : null}

      {error ? <ErrorState message={error} retry={() => void load()} /> : null}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {tasks.length === 0 ? (
              <Card>
                <EmptyState
                  title="No tasks in this view"
                  hint="Schedule a follow-up or switch tabs to view other buckets."
                />
              </Card>
            ) : (
              tasks.map((t) => (
                <FollowUpCard
                  key={t.id}
                  item={t}
                  lead={leadMap.get(t.lead_id)}
                  onChanged={() => void load()}
                />
              ))
            )}
          </div>

          <Card
            title="Site Visit Appointments"
            action={<Calendar className="size-4 text-muted" aria-hidden />}
            className="h-fit"
          >
            {appointments.length === 0 ? (
              <p className="text-table text-muted">No visits scheduled yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {appointments.map((a) => (
                  <li key={a.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-ink">{a.title}</span>
                      <StatusBadge tone={genericStatusTone(a.status)}>
                        {humanize(a.status)}
                      </StatusBadge>
                    </div>
                    <p className="text-table text-muted">{dayTime(a.scheduled_for)}</p>
                    {a.notes ? (
                      <p className="text-label text-muted">{a.notes}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Schedule Follow-up Task"
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <label className="block">
            <span className="mb-1 block text-table font-medium text-ink">
              Prospect
            </span>
            <select
              className="field"
              value={form.lead_id}
              onChange={(e) => setForm({ ...form, lead_id: e.target.value })}
            >
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name}
                </option>
              ))}
            </select>
          </label>
          <InputField
            label="Title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            required
          />
          <InputField
            label="Reason"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            required
          />
          <label className="block">
            <span className="mb-1 block text-table font-medium text-ink">
              Suggested message draft
            </span>
            <textarea
              rows={3}
              className="field"
              value={form.suggested_message}
              onChange={(e) =>
                setForm({ ...form, suggested_message: e.target.value })
              }
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <InputField
              label="Scheduled for"
              type="datetime-local"
              value={form.scheduled_for}
              onChange={(e) =>
                setForm({ ...form, scheduled_for: e.target.value })
              }
              required
            />
            <label className="block">
              <span className="mb-1 block text-table font-medium text-ink">
                Priority
              </span>
              <select
                className="field"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">
              Create Task
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
