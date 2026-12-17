"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useAuth } from "@/components/auth-provider";
import { AppShell } from "@/components/layout/AppShell";
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  MetricStrip,
  PageHeader,
} from "@/components/ui/core";
import { apiFetch } from "@/lib/api";
import { leadStatusLabel } from "@/lib/mappers";
import type { DashboardAnalytics } from "@/lib/types";

export default function AnalyticsPage() {
  const { user } = useAuth();
  const [days, setDays] = useState("30");
  const [data, setData] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardAnalytics>(
        `/api/v1/analytics/dashboard?days=${days}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load analytics.");
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  return (
    <AppShell>
      <PageHeader
        title="Sales & AI Operations Analytics"
        description="Live SQL queries from PostgreSQL — zero fabricated vanity metrics."
        actions={
          <select
            aria-label="Analytics timeframe"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="field h-9 w-auto pr-8 text-table"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="0">All time</option>
          </select>
        }
      />

      {error ? <ErrorState message={error} retry={() => void load()} /> : null}

      {loading || !data ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          <MetricStrip
            items={[
              { label: "Total leads", value: data.kpis.total_leads },
              { label: "Qualified+", value: data.kpis.qualified_leads },
              { label: "Agent runs", value: data.kpis.total_agent_runs },
              { label: "Hindsight OK", value: data.kpis.memory_ops_success },
              { label: "Hindsight errors", value: data.kpis.memory_ops_failed },
            ]}
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Conversion Funnel by Stage">
              {data.pipeline.length === 0 ? (
                <EmptyState title="No pipeline rows in this window" />
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.pipeline.map((p) => ({
                        stage: leadStatusLabel(p.status),
                        count: p.count,
                      }))}
                      layout="vertical"
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="#E2E8F0"
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: "#64748B" }}
                      />
                      <YAxis
                        type="category"
                        dataKey="stage"
                        width={115}
                        tick={{ fontSize: 12, fill: "#172033" }}
                      />
                      <Tooltip />
                      <Bar
                        dataKey="count"
                        fill="#4355D9"
                        radius={[0, 4, 4, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card title="Sales Executive Workload vs Open Handoffs">
              {data.workload.length === 0 ? (
                <EmptyState title="No executive workload data" />
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.workload}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="#E2E8F0"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="executive"
                        tick={{ fontSize: 12, fill: "#172033" }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: "#64748B" }}
                      />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar
                        dataKey="active_leads"
                        name="Active Leads"
                        fill="#0D9488"
                        radius={[4, 4, 0, 0]}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="open_handoffs"
                        name="Open Handoffs"
                        fill="#D97706"
                        radius={[4, 4, 0, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          <Card title="Enquiry Sources">
            {data.sources.length === 0 ? (
              <EmptyState title="No enquiry sources recorded" />
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.sources.map((s) => (
                  <li
                    key={s.source}
                    className="flex items-center justify-between rounded-md border border-line bg-canvas px-4 py-2.5 text-table"
                  >
                    <span className="truncate text-ink">{s.source}</span>
                    <span className="font-semibold tabular-nums text-ink">
                      {s.count}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </AppShell>
  );
}
