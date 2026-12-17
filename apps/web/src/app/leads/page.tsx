"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Kanban, List, Plus, Trash2 } from "lucide-react";
import { z } from "zod";

import { useAuth } from "@/components/auth-provider";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  FilterDropdown,
  IconButton,
  InputField,
  LeadStatusBadge,
  LoadingSkeleton,
  PageHeader,
  PriorityBadge,
  SearchInput,
  StatusBadge,
  type Column,
} from "@/components/ui/core";
import { ConfirmationDialog, Modal, useAction } from "@/components/ui/overlay";
import { apiFetch } from "@/lib/api";
import { leadStatusLabel } from "@/lib/mappers";
import type { Lead, LeadSource, SalesExec } from "@/lib/types";
import { formatRelative, humanize, LEAD_STATUS_OPTIONS } from "@/lib/utils";
import { cx, lakhFromInr } from "@/lib/utils/format";

const CreateLeadSchema = z.object({
  full_name: z.string().min(1, "Name is required"),
  email: z.string().email("Enter a valid email").optional().or(z.literal("")),
  phone: z.string().optional(),
  preferred_location: z.string().optional(),
  bedrooms: z.coerce.number().int().min(1).max(10).optional(),
  budget_lakhs: z.coerce.number().min(5).max(5000).optional(),
  source_slug: z.string().default("website_form"),
  preferred_channel: z
    .enum(["whatsapp", "phone", "email", "simulated"])
    .default("whatsapp"),
  purchase_timeline: z.string().optional(),
  assigned_exec_id: z.string().optional(),
});

function LeadsWorkspace() {
  const params = useSearchParams();
  const { user } = useAuth();
  const act = useAction();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [execs, setExecs] = useState<SalesExec[]>([]);
  const [sources, setSources] = useState<LeadSource[]>([]);
  const [search, setSearch] = useState(params.get("q") || "");
  const [statusFilter, setStatusFilter] = useState("");
  const [view, setView] = useState<"table" | "pipeline">("table");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Lead | null>(null);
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

  useEffect(() => {
    const q = params.get("q");
    if (q !== null) setSearch(q);
  }, [params]);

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
    if (user) void load();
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
          budget_max_inr: d.budget_lakhs
            ? Math.round(d.budget_lakhs * 100_000)
            : undefined,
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
    await act(async () => {
      await apiFetch(`/api/v1/leads/${leadId}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: nextStatus,
          change_reason: "Moved on pipeline board",
        }),
      });
      await load();
    }, `Stage updated to ${leadStatusLabel(nextStatus)}`);
  }

  const canArchive = user?.role === "admin" || user?.role === "manager";

  const columns: Column<Lead>[] = [
    {
      header: "Prospect",
      cell: (ld) => (
        <div className="min-w-0">
          <Link
            href={`/leads/${ld.id}`}
            className="font-semibold text-ink hover:text-accent hover:underline"
          >
            {ld.full_name}
          </Link>
          <p className="text-label text-muted">
            {ld.source_name || "Manual"} · {humanize(ld.preferred_channel)}
            {ld.opted_out ? " · Opted out" : ""}
          </p>
        </div>
      ),
    },
    {
      header: "Stage",
      cell: (ld) => <LeadStatusBadge status={ld.status} />,
    },
    {
      header: "Requirement",
      cell: (ld) => (
        <span className="text-ink">
          {ld.bedrooms ? `${ld.bedrooms} BHK` : "—"} ·{" "}
          {ld.preferred_location || "Area TBD"}
        </span>
      ),
    },
    {
      header: "Budget",
      cell: (ld) => (
        <span className="font-medium tabular-nums text-ink">
          {lakhFromInr(ld.budget_max_inr)}
        </span>
      ),
    },
    {
      header: "Score",
      hideMobile: true,
      cell: (ld) => (
        <span className="inline-flex items-center gap-2">
          <span className="h-1.5 w-12 overflow-hidden rounded-full bg-canvas">
            <span
              className="block h-full rounded-full bg-accent"
              style={{ width: `${ld.qualification_score}%` }}
            />
          </span>
          <span className="text-label font-medium tabular-nums text-ink">
            {ld.qualification_score}
          </span>
        </span>
      ),
    },
    {
      header: "Executive",
      hideMobile: true,
      cell: (ld) => (
        <span className="text-muted">
          {ld.assigned_exec_name || "Unassigned"}
        </span>
      ),
    },
    {
      header: "Updated",
      hideMobile: true,
      cell: (ld) => (
        <span className="text-muted">{formatRelative(ld.updated_at)}</span>
      ),
    },
    {
      header: "Actions",
      className: "text-right",
      cell: (ld) => (
        <div className="inline-flex items-center justify-end gap-1">
          <Link href={`/leads/${ld.id}`} className="link px-2 text-table">
            Open
          </Link>
          {canArchive ? (
            <IconButton
              label={`Archive ${ld.full_name}`}
              onClick={() => setArchiveTarget(ld)}
              className="text-muted hover:bg-red-50 hover:text-danger"
            >
              <Trash2 className="size-4" />
            </IconButton>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <AppShell>
      <PageHeader
        title="Leads & Pipeline"
        description="Manage UrbanNest Realty prospects, qualification scores, and assigned executives."
        actions={
          <>
            <div className="inline-flex rounded-md border border-line bg-surface p-0.5">
              <button
                type="button"
                onClick={() => setView("table")}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-label font-medium",
                  view === "table"
                    ? "bg-accent-soft text-accent-hover"
                    : "text-muted hover:text-ink"
                )}
              >
                <List className="size-3.5" aria-hidden /> Table
              </button>
              <button
                type="button"
                onClick={() => setView("pipeline")}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-label font-medium",
                  view === "pipeline"
                    ? "bg-accent-soft text-accent-hover"
                    : "text-muted hover:text-ink"
                )}
              >
                <Kanban className="size-3.5" aria-hidden /> Pipeline
              </button>
            </div>
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" aria-hidden /> New Lead
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput
          label="Search name, email, phone, or area"
          value={search}
          onChange={setSearch}
          className="flex-1"
        />
        <FilterDropdown
          label="Stage"
          value={statusFilter}
          onChange={setStatusFilter}
          options={LEAD_STATUS_OPTIONS.map((s) => ({
            value: s,
            label: leadStatusLabel(s),
          }))}
        />
      </div>

      {error ? <ErrorState message={error} retry={() => void load()} /> : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : leads.length === 0 ? (
        <Card>
          <EmptyState
            title="No leads match your filter"
            hint="Create a new enquiry or adjust your search criteria."
            action={
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                <Plus className="size-4" aria-hidden /> Add Lead
              </Button>
            }
          />
        </Card>
      ) : view === "table" ? (
        <Card flush>
          <DataTable
            rows={leads}
            columns={columns}
            caption="Sales leads"
          />
        </Card>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {LEAD_STATUS_OPTIONS.map((stage) => {
            const stageLeads = leads.filter((l) => l.status === stage);
            return (
              <section
                key={stage}
                className="flex w-72 shrink-0 flex-col rounded-lg border border-line bg-canvas p-3"
              >
                <header className="mb-3 flex items-center justify-between">
                  <span className="text-table font-semibold text-ink">
                    {leadStatusLabel(stage)}
                  </span>
                  <StatusBadge>{stageLeads.length}</StatusBadge>
                </header>
                <div className="space-y-2.5">
                  {stageLeads.map((ld) => (
                    <div
                      key={ld.id}
                      className="rounded-md border border-line bg-surface p-3"
                    >
                      <Link
                        href={`/leads/${ld.id}`}
                        className="font-semibold text-ink hover:text-accent hover:underline"
                      >
                        {ld.full_name}
                      </Link>
                      <p className="mt-0.5 text-label text-muted">
                        {ld.bedrooms ? `${ld.bedrooms} BHK` : "TBD"} ·{" "}
                        {ld.preferred_location || "Area TBD"} ·{" "}
                        {lakhFromInr(ld.budget_max_inr)}
                      </p>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <PriorityBadge priority={ld.priority} />
                        <select
                          aria-label={`Change stage for ${ld.full_name}`}
                          value={ld.status}
                          onChange={(e) =>
                            void handleStatusChange(ld.id, e.target.value)
                          }
                          className="field h-8 w-auto px-2 py-0 text-label"
                        >
                          {LEAD_STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {leadStatusLabel(opt)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
                  {stageLeads.length === 0 ? (
                    <p className="rounded-md border border-dashed border-line py-6 text-center text-label text-muted">
                      No leads
                    </p>
                  ) : null}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Lead"
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          {formError ? <ErrorState message={formError} /> : null}
          <InputField
            label="Full name *"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            required
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <InputField
              label="Location"
              value={form.preferred_location}
              onChange={(e) =>
                setForm({ ...form, preferred_location: e.target.value })
              }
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-table font-medium text-ink">
                Enquiry source
              </span>
              <select
                className="field"
                value={form.source_slug}
                onChange={(e) => setForm({ ...form, source_slug: e.target.value })}
              >
                {sources.map((s) => (
                  <option key={s.id} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-table font-medium text-ink">
                Preferred channel
              </span>
              <select
                className="field"
                value={form.preferred_channel}
                onChange={(e) =>
                  setForm({ ...form, preferred_channel: e.target.value })
                }
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="phone">Phone</option>
                <option value="email">Email</option>
                <option value="simulated">Simulated</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <InputField
              label="Purchase timeline"
              value={form.purchase_timeline}
              onChange={(e) =>
                setForm({ ...form, purchase_timeline: e.target.value })
              }
              placeholder="e.g. Within 30 days"
            />
            <label className="block">
              <span className="mb-1 block text-table font-medium text-ink">
                Assign executive
              </span>
              <select
                className="field"
                value={form.assigned_exec_id}
                onChange={(e) =>
                  setForm({ ...form, assigned_exec_id: e.target.value })
                }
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
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Saving…" : "Create Lead"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmationDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title={`Archive ${archiveTarget?.full_name || "lead"}?`}
        body="This hides the prospect from the active pipeline. Requirement history and audit records remain preserved in PostgreSQL."
        confirmLabel="Archive"
        danger
        onConfirm={() => {
          if (!archiveTarget) return;
          void act(async () => {
            await apiFetch(`/api/v1/leads/${archiveTarget.id}`, {
              method: "DELETE",
            });
            await load();
          }, `Archived ${archiveTarget.full_name}`);
        }}
      />
    </AppShell>
  );
}

export default function LeadsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-content p-6">
          <LoadingSkeleton rows={6} />
        </div>
      }
    >
      <LeadsWorkspace />
    </Suspense>
  );
}
