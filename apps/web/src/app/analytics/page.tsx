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

import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/components/auth-provider";
import { Card, ErrorBanner, LoadingState, PageHeader } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { DashboardAnalytics } from "@/lib/types";
import { humanize } from "@/lib/utils";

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
    if (user) load();
  }, [user, load]);

  return (
    <AppShell>
      <PageHeader
        title="Sales & AI Operations Analytics"
        description="100% live SQL queries from PostgreSQL — zero fabricated vanity metrics."
        actions={
          <select
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="0">All time</option>
          </select>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}

      {loading || !data ? (
        <LoadingState label="Running analytics queries..." />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            {[
              ["Total Leads", data.kpis.total_leads],
              ["Qualified+", data.kpis.qualified_leads],
              ["Agent Runs", data.kpis.total_agent_runs],
              ["Hindsight OK", data.kpis.memory_ops_success],
              ["Hindsight Errors", data.kpis.memory_ops_failed],
            ].map(([label, val]) => (
              <Card key={String(label)} className="p-4">
                <div className="text-xs text-slate-500">{label}</div>
                <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
                  {val}
                </div>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                Conversion Funnel by Stage
              </h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.pipeline.map((p) => ({ stage: humanize(p.status), count: p.count }))}
                    layout="vertical"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="stage" width={125} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar
                      dataKey="count"
                      fill="#4338CA"
                      radius={[0, 6, 6, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                Sales Executive Workload vs Open Handoffs
              </h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.workload}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="executive" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="active_leads"
                      name="Active Leads"
                      fill="#0284C7"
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
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
