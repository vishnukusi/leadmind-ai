"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MapPin, Plus } from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { AppShell } from "@/components/layout/AppShell";
import { PropertyMatchCard } from "@/components/properties/PropertyMatchCard";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  InputField,
  LoadingSkeleton,
  PageHeader,
  SearchInput,
  StatusBadge,
} from "@/components/ui/core";
import { Modal, useAction } from "@/components/ui/overlay";
import { apiFetch } from "@/lib/api";
import { genericStatusTone } from "@/lib/mappers";
import type { Lead, PropertyItem, PropertyMatch } from "@/lib/types";
import { humanize } from "@/lib/utils";
import { day, lakhFromInr } from "@/lib/utils/format";

function PropertiesWorkspace() {
  const params = useSearchParams();
  const initialLeadId = params.get("leadId") || params.get("lead") || "";
  const { user } = useAuth();
  const act = useAction();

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
      const qs = locationFilter
        ? `?location=${encodeURIComponent(locationFilter)}`
        : "";
      const [pRes, lRes] = await Promise.all([
        apiFetch<PropertyItem[]>(`/api/v1/properties${qs}`),
        apiFetch<{ items: Lead[] }>("/api/v1/leads?page_size=100"),
      ]);
      setPropsList(pRes);
      setLeads(lRes.items);
      if (lRes.items[0]) {
        setSelectedLeadId((prev) => prev || lRes.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load catalogue.");
    } finally {
      setLoading(false);
    }
  }, [locationFilter]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  async function runMatch() {
    if (!selectedLeadId) return;
    setError(null);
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
    await act(async () => {
      await apiFetch("/api/v1/properties", {
        method: "POST",
        body: JSON.stringify({
          code: form.code.trim(),
          name: form.name.trim(),
          location: form.location.trim(),
          bedrooms: Number(form.bedrooms),
          configuration: `${form.bedrooms} BHK Apartment`,
          price_min_inr: Math.round(Number(form.price_min_lakhs) * 100_000),
          price_max_inr: Math.round(Number(form.price_max_lakhs) * 100_000),
          possession_date: form.possession_date.trim() || undefined,
          connectivity_info: form.connectivity_info.trim() || undefined,
        }),
      });
      setCreateOpen(false);
      await load();
    }, "Property added to catalogue");
  }

  const selectedLead = leads.find((l) => l.id === selectedLeadId) || null;

  return (
    <AppShell>
      <PageHeader
        title="Property Catalogue & Matching"
        description="Deterministic Hyderabad matching grounded strictly in stored catalogue rows."
        actions={
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" aria-hidden /> Add Property
          </Button>
        }
      />

      {error ? <ErrorState message={error} retry={() => void load()} /> : null}

      <Card
        title="Deterministic Lead Matcher"
        action={
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <select
              aria-label="Select lead to match"
              value={selectedLeadId}
              onChange={(e) => setSelectedLeadId(e.target.value)}
              className="field h-9 w-auto max-w-full min-w-0 pr-8 text-table"
            >
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name} ({l.bedrooms || "?"} BHK ·{" "}
                  {l.preferred_location || "Any"} ·{" "}
                  {lakhFromInr(l.budget_max_inr)})
                </option>
              ))}
            </select>
            <Button variant="primary" size="sm" onClick={() => void runMatch()}>
              Match Properties
            </Button>
          </div>
        }
      >
        <p className="text-table text-muted">
          Explains exact vs approximate fits across budget, location, and BHK
          with exact INR deltas.
        </p>

        {matches ? (
          matches.length === 0 ? (
            <EmptyState title="No matching properties" />
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {matches.map((m) => (
                <PropertyMatchCard
                  key={m.property.id}
                  match={m}
                  lead={selectedLead}
                />
              ))}
            </div>
          )
        ) : null}
      </Card>

      <div className="max-w-md">
        <SearchInput
          label="Filter by Hyderabad area (e.g. Kondapur, Gachibowli, Kokapet)"
          value={locationFilter}
          onChange={setLocationFilter}
        />
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : propsList.length === 0 ? (
        <Card>
          <EmptyState
            title="No properties found"
            hint="Clear the location filter or add a property listing."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {propsList.map((p) => (
            <Card key={p.id} className="flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-label text-muted">{p.code}</p>
                    <h3 className="font-semibold text-ink">{p.name}</h3>
                  </div>
                  <StatusBadge tone={genericStatusTone(p.availability_status)}>
                    {humanize(p.availability_status)}
                  </StatusBadge>
                </div>

                <p className="mt-2 flex items-center gap-1.5 text-table text-muted">
                  <MapPin className="size-3.5 shrink-0" aria-hidden />
                  <span>
                    {p.location} · {p.configuration}
                  </span>
                </p>

                <p className="mt-2 text-section font-semibold tabular-nums text-ink">
                  {lakhFromInr(p.price_min_inr)} – {lakhFromInr(p.price_max_inr)}
                </p>

                {p.connectivity_info ? (
                  <p className="mt-2 text-table text-muted">
                    {p.connectivity_info}
                  </p>
                ) : null}

                {p.amenities_json.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1">
                    {p.amenities_json.slice(0, 5).map((a) => (
                      <StatusBadge key={a}>{a}</StatusBadge>
                    ))}
                  </div>
                ) : null}
              </div>

              <p className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-label text-muted">
                <span>Possession: {p.possession_date || "Verify"}</span>
                <span>
                  {p.is_demo_data ? "Demo · " : ""}Verified {day(p.last_verified_at)}
                </span>
              </p>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Property"
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <InputField
              label="Bedrooms"
              type="number"
              min={1}
              max={10}
              value={form.bedrooms}
              onChange={(e) => setForm({ ...form, bedrooms: e.target.value })}
              required
            />
            <InputField
              label="Min (₹ Lakhs)"
              type="number"
              value={form.price_min_lakhs}
              onChange={(e) =>
                setForm({ ...form, price_min_lakhs: e.target.value })
              }
              required
            />
            <InputField
              label="Max (₹ Lakhs)"
              type="number"
              value={form.price_max_lakhs}
              onChange={(e) =>
                setForm({ ...form, price_max_lakhs: e.target.value })
              }
              required
            />
          </div>
          <InputField
            label="Possession date"
            value={form.possession_date}
            onChange={(e) =>
              setForm({ ...form, possession_date: e.target.value })
            }
          />
          <InputField
            label="Connectivity notes"
            value={form.connectivity_info}
            onChange={(e) =>
              setForm({ ...form, connectivity_info: e.target.value })
            }
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">
              Add Property
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}

export default function PropertiesPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-content p-6">
          <LoadingSkeleton rows={6} />
        </div>
      }
    >
      <PropertiesWorkspace />
    </Suspense>
  );
}
