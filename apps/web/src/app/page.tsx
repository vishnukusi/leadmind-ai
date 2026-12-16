"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  UserCheck,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/components/auth-provider";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
} from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { DashboardAnalytics, FollowupTask } from "@/lib/types";
import { formatRelative, humanize } from "@/lib/utils";

const PIE_COLORS = ["#4338CA", "#0284C7", "#059669", "#D97706", "#64748B", "#7C3AED"];

interface ActivityItem {
  id: string;
  lead_id: string | null;
  action_type: string;
  summary: string;
  provider: string | null;
  memory_used: boolean;
  status: string;
  created_at: string;
}

export default function OverviewPage() {
  const { user, health } = useAuth();
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [pendingTasks, setPendingTasks] = useState<FollowupTask[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [a, f, act] = await Promise.all([
        apiFetch<DashboardAnalytics>("/api/v1/analytics/dashboard?days=30"),
        apiFetch<FollowupTask[]>("/api/v1/followups?bucket=pending_approval"),
        apiFetch<ActivityItem[]>("/api/v1/analytics/activity?limit=8"),
      ]);
      setAnalytics(a);
      setPendingTasks(f.slice(0, 5));
      setActivity(act);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  async function quickApprove(taskId: string) {
    try {
      await apiFetch(`/api/v1/followups/${taskId}/action`, {
        method: "POST",
        body: JSON.stringify({ action: "approve" }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed.");
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Sales Overview"
        description="Live PostgreSQL pipeline, follow-ups awaiting review, and Hindsight memory status."
        actions={
          <>
            <Link href="/memory">
              <Button variant="secondary" size="sm">
                <BrainCircuit className="h-3.5 w-3.5" />
                Memory Compare
              </Button>
            </Link>
            <Link href="/conversations">
              <Button size="sm">Open Conversations</Button>
            </Link>
          </>
        }
      />

      {error ? (
        <div className="mb-5">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}

      {loading ? (
        <LoadingState label="Loading workspace metrics..." />
      ) : analytics ? (
        <div className="space-y-6">
          {analytics.contains_demo_data ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900">
              <span>
                <strong>Demonstration dataset active:</strong> UrbanNest Realty leads and properties
                are fictional Hyderabad records stored in PostgreSQL.
              </span>
              <Link href="/settings" className="font-semibold underline">
                View integration status
              </Link>
            </div>
          ) : null}

          {/* Concise Judging Walkthrough Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "1 · Problem & Enquiry",
                text: "Leads arrive across portals & WhatsApp; buyers hate repeating needs.",
                href: "/leads",
              },
              {
                step: "2 · Hindsight Memory",
                text: "Isolated banks retain evolving budgets, areas, promises & preferences.",
                href: "/memory",
              },
              {
                step: "3 · Grounded Follow-up",
                text: "Matches stored inventory with approval gates, caps & opt-out checks.",
                href: "/follow-ups",
              },
              {
                step: "4 · Human Handoff",
                text: "Escalates visits & negotiations with a complete salesperson briefing.",
                href: "/handoffs",
              },
            ].map((item) => (
              <Link
                key={item.step}
                href={item.href}
                className="rounded-xl border border-slate-200/80 bg-white p-3.5 transition-colors hover:border-indigo-300"
              >
                <div className="text-xs font-semibold text-accent">{item.step}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{item.text}</p>
              </Link>
            ))}
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              {
                label: "Active Leads (30d)",
                value: analytics.kpis.total_leads,
                sub: `${analytics.kpis.qualified_leads} qualified+`,
                icon: Users,
                href: "/leads",
              },
              {
                label: "Follow-ups Due / Overdue",
                value: analytics.kpis.followups_due_today + analytics.kpis.overdue_followups,
                sub: `${analytics.kpis.pending_approvals} awaiting approval`,
                icon: CalendarClock,
                href: "/follow-ups",
              },
              {
                label: "Open Handoffs",
                value: analytics.kpis.open_handoffs,
                sub: `${analytics.kpis.site_visits_scheduled} visits scheduled`,
                icon: UserCheck,
                href: "/handoffs",
              },
              {
                label: "Hindsight Memory Ops",
                value: analytics.kpis.memory_ops_success,
                sub:
                  analytics.kpis.memory_ops_failed > 0
                    ? `${analytics.kpis.memory_ops_failed} unavailable/failed`
                    : `Status: ${humanize(health?.hindsight.status || "unknown")}`,
                icon: BrainCircuit,
                href: "/memory",
              },
            ].map(({ label, value, sub, icon: Icon, href }) => (
              <Link key={label} href={href}>
                <Card className="p-4 transition-colors hover:border-indigo-300">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">{label}</span>
                    <Icon className="h-4 w-4 text-slate-400" />
                  </div>
                  <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                    {value}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">{sub}</div>
                </Card>
              </Link>
            ))}
          </div>

          {/* Service Connectivity Panel */}
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  name: "PostgreSQL (System of Record)",
                  status: health?.database.status || "unreachable",
                  detail: health?.database.detail || "Primary transactional CRM & audit store",
                },
                {
                  name: "Hindsight Memory (Vectorize)",
                  status: health?.hindsight.status || "unreachable",
                  detail:
                    health?.hindsight.detail ||
                    (health?.hindsight.endpoint
                      ? `Endpoint: ${health.hindsight.endpoint}`
                      : "Configure HINDSIGHT_API_URL to enable live memory."),
                },
                {
                  name: "LLM Orchestrator",
                  status: health?.llm.status || "unconfigured",
                  detail:
                    health?.llm.detail ||
                    "Provider-independent JSON extraction (Groq / OpenAI-compatible)",
                },
              ].map((svc) => (
                <div
                  key={svc.name}
                  className="flex flex-col justify-between rounded-lg border border-slate-100 bg-slate-50/70 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">{svc.name}</span>
                    <Badge status={svc.status}>{humanize(svc.status)}</Badge>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-slate-500">{svc.detail}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Lead Pipeline</h2>
                  <p className="text-xs text-slate-500">Real stage counts from PostgreSQL</p>
                </div>
                <Link
                  href="/leads"
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  Manage <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.pipeline.map((p) => ({
                      stage: humanize(p.status),
                      count: p.count,
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="stage"
                      tick={{ fontSize: 11, fill: "#64748B" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: "#64748B" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 10,
                        border: "1px solid #E2E8F0",
                        fontSize: 12,
                      }}
                    />
                    <Bar
                      dataKey="count"
                      fill="#4338CA"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="text-sm font-semibold text-slate-900">Enquiry Sources</h2>
              <p className="mb-3 text-xs text-slate-500">Attribution across channels</p>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.sources.filter((s) => s.count > 0)}
                      dataKey="count"
                      nameKey="source"
                      innerRadius={44}
                      outerRadius={72}
                      paddingAngle={2}
                      isAnimationActive={false}
                    >
                      {analytics.sources
                        .filter((s) => s.count > 0)
                        .map((entry, idx) => (
                          <Cell key={entry.source} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-slate-600">
                {analytics.sources.map((s, idx) => (
                  <div key={s.source} className="flex items-center justify-between gap-1">
                    <span className="flex items-center gap-1.5 truncate">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="truncate">{s.source}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{s.count}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Pending Follow-ups & Recent Agent Activity */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Follow-ups Awaiting Approval
                </h2>
                <Link href="/follow-ups" className="text-xs font-medium text-accent hover:underline">
                  View all
                </Link>
              </div>
              {pendingTasks.length === 0 ? (
                <EmptyState
                  title="All caught up"
                  description="No drafted follow-ups are waiting for human review."
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {pendingTasks.map((t) => (
                    <div key={t.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-slate-900">
                            {t.title}
                          </span>
                          <Badge status={t.priority}>{humanize(t.priority)}</Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">{t.reason}</p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Due {formatRelative(t.scheduled_for)} · {humanize(t.channel)}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => quickApprove(t.id)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Approve
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Recent Agent Activity</h2>
                <Link href="/analytics" className="text-xs font-medium text-accent hover:underline">
                  Analytics
                </Link>
              </div>
              {activity.length === 0 ? (
                <EmptyState
                  title="No agent runs yet"
                  description="Send a message in Conversations to watch qualification and memory activity."
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {activity.map((a) => (
                    <div key={a.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800">
                          {humanize(a.action_type)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatRelative(a.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">{a.summary}</p>
                      <div className="mt-1 flex items-center gap-1.5">
                        {a.provider ? <Badge>{a.provider}</Badge> : null}
                        <Badge status={a.memory_used ? "connected" : "disabled"}>
                          {a.memory_used ? "Memory used" : "No live recall"}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
