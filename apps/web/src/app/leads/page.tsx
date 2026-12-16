"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Kanban, List, Plus, Search, Trash2 } from "lucide-react";
import { z } from "zod";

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
} from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { Lead, LeadSource, SalesExec } from "@/lib/types";
import { formatINR, formatRelative, humanize, LEAD_STATUS_OPTIONS } from "@/lib/utils";

const CreateLeadSchema = z.object({
  full_name: z.string().min(1, "Name is required"),
  email: z.string().email("Enter a valid email").optional().or(z.literal("")),
  phone: z.string().optional(),
  preferred_location: z.string().optional(),
  bedrooms: z.coerce.number().int().min(1).max(10).optional(),
  budget_lakhs: z.coerce.number().min(5).max(5000).optional(),
  source_slug: z.string().default("website_form"),
  preferred_channel: z.enum(["whatsapp", "phone", "email", "simulated"]).default("whatsapp"),
  purchase_timeline: z.string().optional(),
  assigned_exec_id: z.string().optional(),
});

export default function LeadsPage() {
  const { user } = useAuth();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [execs, setExecs] = useState<SalesExec[]>([]);
  const [sources, setSources] = useState<LeadSource[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [view, setView] = useState<"table" | "pipeline">("table");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    preferred_location: "Gachibowli",
    bedrooms: "3",
    budget_lakhs: "85",
    source_slug: "website_form",
    preferred_channel: "whatsapp",
    purchase_timeline: "Within 30 days",
    assigned_exec_id: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page_size: "100" });
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter) qs.set("status", statusFilter);
      const [leadRes, execRes, srcRes] = await Promise.all([
        apiFetch<{ items: Lead[]; total: number }>(`/api/v1/leads?${qs}`),
        apiFetch<SalesExec[]>("/api/v1/leads/executives"),
        apiFetch<LeadSource[]>("/api/v1/leads/sources"),
      ]);
      setLeads(leadRes.items);
      setExecs(execRes);
      setSources(srcRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load leads.");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = CreateLeadSchema.safeParse({
      ...form,
      bedrooms: form.bedrooms ? Number(form.bedrooms) : undefined,
      budget_lakhs: form.budget_lakhs ? Number(form.budget_lakhs) : undefined,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || "Please check form inputs.");
      return;
    }
    setSaving(true);
    try {
      const d = parsed.data;
      await apiFetch("/api/v1/leads", {
        method: "POST",
        body: JSON.stringify({
          full_name: d.full_name,
          email: d.email || undefined,
          phone: d.phone || undefined,
          property_type: "apartment",
          bedrooms: d.bedrooms,
          preferred_location: d.preferred_location || undefined,
          budget_max_inr: d.budget_lakhs ? Math.round(d.budget_lakhs * 100_000) : undefined,
          source_slug: d.source_slug,
          preferred_channel: d.preferred_channel,
          purchase_timeline: d.purchase_timeline || undefined,
          assigned_exec_id: d.assigned_exec_id || undefined,
        }),
      });
      setCreateOpen(false);
      setForm({
        full_name: "",
        email: "",
        phone: "",
        preferred_location: "",
        bedrooms: "2",
        budget_lakhs: "",
        source_slug: "website_form",
        preferred_channel: "whatsapp",
        purchase_timeline: "",
        assigned_exec_id: "",
      });
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not create lead.");
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(leadId: string, nextStatus: string) {
    try {
      await apiFetch(`/api/v1/leads/${leadId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus, change_reason: "Moved on pipeline board" }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed.");
    }
  }

  async function handleArchive(leadId: string, name: string) {
    if (!window.confirm(`Archive lead "${name}"? History remains preserved in PostgreSQL.`)) return;
    try {
      await apiFetch(`/api/v1/leads/${leadId}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Archive failed.");
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Leads & Pipeline"
        description="Manage UrbanNest Realty prospects, qualification scores, and assigned executives."
        actions={
          <>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                onClick={() => setView("table")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                  view === "table" ? "bg-slate-900 text-white" : "text-slate-600"
                }`}
              >
                <List className="h-3.5 w-3.5" /> Table
              </button>
              <button
                onClick={() => setView("pipeline")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                  view === "pipeline" ? "bg-slate-900 text-white" : "text-slate-600"
                }`}
              >
                <Kanban className="h-3.5 w-3.5" /> Pipeline
              </button>
            </div>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> New Lead
            </Button>
          </>
        }
      />

      <Card className="mb-5 p-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone, or area..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-accent focus:bg-white focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All stages</option>
            {LEAD_STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {humanize(st)}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}

      {loading ? (
        <LoadingState label="Loading leads..." />
      ) : leads.length === 0 ? (
        <EmptyState
          title="No leads match your filter"
          description="Create a new enquiry or adjust your search criteria."
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Add Lead
            </Button>
          }
        />
      ) : view === "table" ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-3">Prospect</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3">Requirement</th>
                  <th className="px-4 py-3">Budget</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Executive</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leads.map((ld) => (
                  <tr key={ld.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/leads/${ld.id}`}
                        className="font-semibold text-slate-900 hover:text-accent"
                      >
                        {ld.full_name}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {ld.source_name || "Manual"} · {humanize(ld.preferred_channel)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge status={ld.status}>{humanize(ld.status)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {ld.bedrooms ? `${ld.bedrooms} BHK` : "—"} · {ld.preferred_location || "Area TBD"}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 tabular-nums">
                      {formatINR(ld.budget_max_inr)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-accent"
                            style={{ width: `${ld.qualification_score}%` }}
                          />
                        </div>
                        <span className="text-xs font-medium text-slate-600 tabular-nums">
                          {ld.qualification_score}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {ld.assigned_exec_name || "Unassigned"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatRelative(ld.updated_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Link href={`/leads/${ld.id}`}>
                          <Button variant="secondary" size="sm">
                            Open
                          </Button>
                        </Link>
                        <button
                          onClick={() => handleArchive(ld.id, ld.full_name)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Archive lead"
                          aria-label={`Archive ${ld.full_name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {LEAD_STATUS_OPTIONS.map((stage) => {
            const stageLeads = leads.filter((l) => l.status === stage);
            return (
              <div
                key={stage}
                className="flex w-72 shrink-0 flex-col rounded-xl border border-slate-200 bg-slate-50/80 p-3"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">{humanize(stage)}</span>
                  <Badge>{stageLeads.length}</Badge>
                </div>
                <div className="space-y-2.5">
                  {stageLeads.map((ld) => (
                    <Card key={ld.id} className="p-3">
                      <Link
                        href={`/leads/${ld.id}`}
                        className="text-sm font-semibold text-slate-900 hover:text-accent"
                      >
                        {ld.full_name}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {ld.bedrooms ? `${ld.bedrooms} BHK` : "TBD"} · {ld.preferred_location || "Area TBD"} ·{" "}
                        {formatINR(ld.budget_max_inr)}
                      </p>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <Badge status={ld.priority}>{humanize(ld.priority)}</Badge>
                        <select
                          value={ld.status}
                          onChange={(e) => handleStatusChange(ld.id, e.target.value)}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px]"
                        >
                          {LEAD_STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {humanize(opt)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </Card>
                  ))}
                  {stageLeads.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-[11px] text-slate-400">
                      No leads
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create New Lead">
        <form onSubmit={handleCreate} className="space-y-3.5">
          {formError ? <ErrorBanner message={formError} /> : null}
          <InputField
            label="Full name *"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <InputField
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <InputField
              label="Phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+91-98480-..."
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <InputField
              label="Location"
              value={form.preferred_location}
              onChange={(e) => setForm({ ...form, preferred_location: e.target.value })}
            />
            <InputField
              label="Bedrooms"
              type="number"
              min={1}
              max={10}
              value={form.bedrooms}
              onChange={(e) => setForm({ ...form, bedrooms: e.target.value })}
            />
            <InputField
              label="Budget (₹ Lakhs)"
              type="number"
              value={form.budget_lakhs}
              onChange={(e) => setForm({ ...form, budget_lakhs: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-700">Enquiry source</span>
              <select
                value={form.source_slug}
                onChange={(e) => setForm({ ...form, source_slug: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {sources.map((s) => (
                  <option key={s.id} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-700">Preferred channel</span>
              <select
                value={form.preferred_channel}
                onChange={(e) => setForm({ ...form, preferred_channel: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="phone">Phone</option>
                <option value="email">Email</option>
                <option value="simulated">Simulated</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <InputField
              label="Purchase timeline"
              value={form.purchase_timeline}
              onChange={(e) => setForm({ ...form, purchase_timeline: e.target.value })}
              placeholder="e.g. Within 30 days"
            />
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-700">Assign executive</span>
              <select
                value={form.assigned_exec_id}
                onChange={(e) => setForm({ ...form, assigned_exec_id: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Unassigned</option>
                {execs.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.display_name} ({ex.active_lead_count})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Create Lead"}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
