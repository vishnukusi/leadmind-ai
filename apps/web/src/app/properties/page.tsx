"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, MapPin, Plus, Sparkles } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/components/auth-provider";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  InputField,
  LoadingState,
  Modal,
  PageHeader,
} from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { Lead, PropertyItem, PropertyMatch } from "@/lib/types";
import { formatDateTime, formatINR, humanize } from "@/lib/utils";

function PropertiesWorkspace() {
  const params = useSearchParams();
  const initialLeadId = params.get("leadId") || "";
  const { user } = useAuth();

  const [propsList, setPropsList] = useState<PropertyItem[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [selectedLeadId, setSelectedLeadId] = useState(initialLeadId);
  const [matches, setMatches] = useState<PropertyMatch[] | null>(null);
  const [locationFilter, setLocationFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    code: "",
    name: "",
    location: "Kokapet",
    bedrooms: "3",
    price_min_lakhs: "80",
    price_max_lakhs: "90",
    possession_date: "Ready to move",
    connectivity_info: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = locationFilter ? `?location=${encodeURIComponent(locationFilter)}` : "";
      const [pRes, lRes] = await Promise.all([
        apiFetch<PropertyItem[]>(`/api/v1/properties${qs}`),
        apiFetch<{ items: Lead[] }>("/api/v1/leads?page_size=100"),
      ]);
      setPropsList(pRes);
      setLeads(lRes.items);
      if (!selectedLeadId && lRes.items[0]) setSelectedLeadId(lRes.items[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load catalogue.");
    } finally {
      setLoading(false);
    }
  }, [locationFilter, selectedLeadId]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  async function runMatch() {
    if (!selectedLeadId) return;
    try {
      const res = await apiFetch<PropertyMatch[]>(
        `/api/v1/properties/match/${selectedLeadId}?limit=6`
      );
      setMatches(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Matching failed.");
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/properties", {
        method: "POST",
        body: JSON.stringify({
          code: form.code,
          name: form.name,
          location: form.location,
          bedrooms: Number(form.bedrooms),
          configuration: `${form.bedrooms} BHK Apartment`,
          price_min_inr: Math.round(Number(form.price_min_lakhs) * 100_000),
          price_max_inr: Math.round(Number(form.price_max_lakhs) * 100_000),
          possession_date: form.possession_date,
          connectivity_info: form.connectivity_info || undefined,
        }),
      });
      setCreateOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add property.");
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Property Catalogue & Matching"
        description="Fictional UrbanNest Hyderabad inventory. Recommendations are deterministic and grounded strictly in stored rows."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Add Property
          </Button>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}

      {/* Deterministic Matcher Workbench */}
      <Card className="mb-6 border-indigo-100 bg-indigo-50/40 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-indigo-950">
              <Sparkles className="h-4 w-4 text-accent" />
              Deterministic Lead Matcher
            </h2>
            <p className="text-xs text-slate-600">
              Explains exact vs approximate matches and exact INR budget deltas.
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <select
              value={selectedLeadId}
              onChange={(e) => setSelectedLeadId(e.target.value)}
              className="w-full max-w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm sm:w-auto"
            >
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name} ({l.bedrooms || "?"} BHK · {l.preferred_location || "Any"} ·{" "}
                  {formatINR(l.budget_max_inr)})
                </option>
              ))}
            </select>
            <Button size="sm" onClick={runMatch}>
              Match Properties
            </Button>
          </div>
        </div>

        {matches ? (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {matches.map((m) => (
              <Card key={m.property.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{m.property.name}</div>
                    <div className="text-xs text-slate-500">
                      {m.property.location} · {m.property.configuration}
                    </div>
                  </div>
                  <Badge status={m.match_type}>
                    {humanize(m.match_type)} · {m.match_score}
                  </Badge>
                </div>
                <div className="mt-2 text-xs font-semibold text-slate-800">
                  {formatINR(m.property.price_min_inr)} – {formatINR(m.property.price_max_inr)}
                </div>
                <ul className="mt-2 space-y-1 text-[11px] text-emerald-700">
                  {m.reasons.slice(0, 2).map((r, i) => (
                    <li key={i} className="flex items-start gap-1">
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
                {m.concerns.length > 0 ? (
                  <p className="mt-1.5 text-[11px] text-amber-700">{m.concerns[0]}</p>
                ) : null}
              </Card>
            ))}
          </div>
        ) : null}
      </Card>

      <div className="mb-4 flex items-center gap-2">
        <input
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          placeholder="Filter by Hyderabad area (e.g. Kondapur, Gachibowli, Kokapet)..."
          className="w-full max-w-md rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-accent focus:outline-none"
        />
      </div>

      {loading ? (
        <LoadingState label="Loading property catalogue..." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {propsList.map((p) => (
            <Card key={p.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-medium text-slate-400">{p.code}</div>
                    <h3 className="text-sm font-semibold text-slate-900">{p.name}</h3>
                  </div>
                  <Badge status={p.availability_status}>{humanize(p.availability_status)}</Badge>
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  <span>
                    {p.location} · {p.configuration}
                  </span>
                </div>
                <div className="mt-2 text-base font-semibold text-slate-900 tabular-nums">
                  {formatINR(p.price_min_inr)} – {formatINR(p.price_max_inr)}
                </div>
                <p className="mt-2 text-xs text-slate-600">{p.connectivity_info}</p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {p.amenities_json.slice(0, 5).map((a) => (
                    <Badge key={a}>{a}</Badge>
                  ))}
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[10px] text-slate-400">
                <span>Possession: {p.possession_date || "Verify"}</span>
                <span>
                  {p.is_demo_data ? "Demo · " : ""}Verified {formatDateTime(p.last_verified_at)}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add Property">
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <InputField
              label="Code *"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              placeholder="UN-TEL-305"
              required
            />
            <InputField
              label="Location *"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              required
            />
          </div>
          <InputField
            label="Property name *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          <div className="grid grid-cols-3 gap-3">
            <InputField
              label="Bedrooms"
              type="number"
              value={form.bedrooms}
              onChange={(e) => setForm({ ...form, bedrooms: e.target.value })}
              required
            />
            <InputField
              label="Min (₹ Lakhs)"
              type="number"
              value={form.price_min_lakhs}
              onChange={(e) => setForm({ ...form, price_min_lakhs: e.target.value })}
              required
            />
            <InputField
              label="Max (₹ Lakhs)"
              type="number"
              value={form.price_max_lakhs}
              onChange={(e) => setForm({ ...form, price_max_lakhs: e.target.value })}
              required
            />
          </div>
          <InputField
            label="Possession date"
            value={form.possession_date}
            onChange={(e) => setForm({ ...form, possession_date: e.target.value })}
          />
          <InputField
            label="Connectivity notes"
            value={form.connectivity_info}
            onChange={(e) => setForm({ ...form, connectivity_info: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Add Property</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}

export default function PropertiesPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading properties..." />}>
      <PropertiesWorkspace />
    </Suspense>
  );
}
