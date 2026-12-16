"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Calendar, CheckCircle2, Play, Plus, XCircle } from "lucide-react";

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
import type { Appointment, FollowupTask, Lead } from "@/lib/types";
import { formatDateTime, humanize } from "@/lib/utils";

const BUCKETS = [
  { key: "", label: "All" },
  { key: "pending_approval", label: "Pending Approval" },
  { key: "overdue", label: "Overdue" },
  { key: "due_today", label: "Due Today" },
  { key: "upcoming", label: "Upcoming" },
  { key: "completed", label: "Completed" },
];

export default function FollowupsPage() {
  const { user } = useAuth();
  const [bucket, setBucket] = useState("");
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
      if (!form.lead_id && lRes.items[0]) {
        setForm((prev) => ({ ...prev, lead_id: lRes.items[0].id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load follow-ups.");
    } finally {
      setLoading(false);
    }
  }, [bucket, form.lead_id]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  async function act(taskId: string, action: "approve" | "reject" | "complete" | "cancel") {
    try {
      await apiFetch(`/api/v1/followups/${taskId}/action`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Action '${action}' failed.`);
    }
  }

  async function runDueNow() {
    setNotice(null);
    try {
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Worker run failed.");
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create task.");
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Follow-up Engine"
        description="Context-driven scheduling with frequency caps, opt-out compliance, and human approval."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={runDueNow}>
              <Play className="h-3.5 w-3.5" /> Run Due Tasks
            </Button>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Schedule Follow-up
            </Button>
          </>
        }
      />

      <div className="mb-5 flex flex-wrap gap-1.5">
        {BUCKETS.map((b) => (
          <button
            key={b.key}
            onClick={() => setBucket(b.key)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              bucket === b.key
                ? "border-accent bg-accent text-white"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {b.label}
          </button>
        ))}
      </div>

      {notice ? (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}

      {loading ? (
        <LoadingState label="Loading follow-up queue..." />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {tasks.length === 0 ? (
              <EmptyState
                title="No tasks in this bucket"
                description="Schedule a follow-up or switch buckets to view upcoming work."
              />
            ) : (
              tasks.map((t) => (
                <Card key={t.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">{t.title}</h3>
                        <Badge status={t.status}>{humanize(t.status)}</Badge>
                        <Badge status={t.priority}>{humanize(t.priority)}</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {t.lead_name} · {humanize(t.channel)} · Due {formatDateTime(t.scheduled_for)}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-slate-700">
                    <strong>Reason:</strong> {t.reason}
                  </p>
                  {t.suggested_message ? (
                    <div className="mt-2 rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs text-slate-700">
                      <span className="font-medium text-slate-500">Suggested draft: </span>
                      <SafeRichText text={t.suggested_message} />
                    </div>
                  ) : null}
                  {t.last_error ? (
                    <p className="mt-2 text-[11px] text-rose-700">{t.last_error}</p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {t.status === "pending_approval" ? (
                      <>
                        <Button size="sm" onClick={() => act(t.id, "approve")}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Schedule
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => act(t.id, "reject")}>
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </Button>
                      </>
                    ) : null}
                    {t.status === "scheduled" ? (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => act(t.id, "complete")}>
                          Mark Complete
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => act(t.id, "cancel")}>
                          Cancel
                        </Button>
                      </>
                    ) : null}
                  </div>
                </Card>
              ))
            )}
          </div>

          <Card className="h-fit p-5">
            <div className="mb-3 flex items-center gap-2">
              <Calendar className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-slate-900">Site Visit Appointments</h2>
            </div>
            {appointments.length === 0 ? (
              <p className="text-xs text-slate-500">No visits scheduled yet.</p>
            ) : (
              <div className="space-y-3">
                {appointments.map((a) => (
                  <div key={a.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">{a.title}</span>
                      <Badge status={a.status}>{humanize(a.status)}</Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">{formatDateTime(a.scheduled_for)}</p>
                    {a.notes ? <p className="mt-1 text-[11px] text-slate-500">{a.notes}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Schedule Follow-up Task">
        <form onSubmit={handleCreate} className="space-y-3.5">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">Prospect</span>
            <select
              value={form.lead_id}
              onChange={(e) => setForm({ ...form, lead_id: e.target.value })}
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
          <InputField
            label="Suggested message draft"
            value={form.suggested_message}
            onChange={(e) => setForm({ ...form, suggested_message: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <InputField
              label="Scheduled for"
              type="datetime-local"
              value={form.scheduled_for}
              onChange={(e) => setForm({ ...form, scheduled_for: e.target.value })}
              required
            />
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-700">Priority</span>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Task</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
