"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { useAuth } from "@/components/auth-provider";
import { MemoryStory } from "@/components/dashboard/MemoryStory";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LeadStatusBadge,
  LoadingSkeleton,
  MetricStrip,
  PageHeader,
  StatusIndicator,
  Timeline,
  UserAvatar,
  buttonClass,
} from "@/components/ui/core";
import { useAction } from "@/components/ui/overlay";
import { apiFetch } from "@/lib/api";
import {
  leadStatusLabel,
  mapHealthToIntegrations,
  mapRequirementHistory,
} from "@/lib/mappers";
import type {
  ActivityItem,
  DashboardAnalytics,
  FollowupTask,
  Lead,
  LeadDetail,
} from "@/lib/types";
import { humanize } from "@/lib/utils";
import { dayTime } from "@/lib/utils/format";

export default function OverviewPage() {
  const { user, organization, health } = useAuth();
  const act = useAction();

  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [pendingTasks, setPendingTasks] = useState<FollowupTask[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [storyLead, setStoryLead] = useState<LeadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [greeting, setGreeting] = useState("Welcome");

  useEffect(() => {
    const h = new Date().getHours();
    setGreeting(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [a, leadRes, tasks, acts] = await Promise.all([
        apiFetch<DashboardAnalytics>("/api/v1/analytics/dashboard?days=30"),
        apiFetch<{ items: Lead[]; total: number }>("/api/v1/leads?page_size=50"),
        apiFetch<FollowupTask[]>("/api/v1/followups?bucket=pending_approval"),
        apiFetch<ActivityItem[]>("/api/v1/analytics/activity?limit=8"),
      ]);
      setAnalytics(a);
      setLeads(leadRes.items);
      setPendingTasks(tasks.slice(0, 5));
      setActivity(acts);

      const preferred =
        leadRes.items.find((l) => l.full_name.toLowerCase().includes("priya")) ||
        leadRes.items.find((l) => l.full_name.toLowerCase().includes("arjun")) ||
        leadRes.items[0];
      if (preferred) {
        apiFetch<LeadDetail>(`/api/v1/leads/${preferred.id}`)
          .then((detail) => setStoryLead(detail))
          .catch(() => setStoryLead(null));
      } else {
        setStoryLead(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const firstName = user?.full_name.split(" ")[0];
  const header = (
    <PageHeader
      title={firstName ? `${greeting}, ${firstName}` : "Sales Overview"}
      description="Here is what is happening across your PostgreSQL CRM and Hindsight memory workspace."
      actions={
        <>
          <Link href="/memory" className={buttonClass("secondary")}>
            Memory compare
          </Link>
          <Link href="/conversations" className={buttonClass("primary")}>
            Open conversations
          </Link>
        </>
      }
    />
  );

  const highPriorityLeads = leads
    .filter((l) => l.priority === "high" || l.priority === "urgent")
    .sort((a, b) => b.qualification_score - a.qualification_score)
    .slice(0, 6);

  const pipeline = analytics?.pipeline || [];
  const maxStage = Math.max(1, ...pipeline.map((p) => p.count));
  const leadNameMap = new Map(leads.map((l) => [l.id, l.full_name]));
  const healthItems = mapHealthToIntegrations(health);

  return (
    <AppShell>
      {header}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : error || !analytics ? (
        <ErrorState
          message={error || "Dashboard data is unavailable."}
          retry={() => void load()}
        />
      ) : (
        <>
          {analytics.contains_demo_data || organization?.is_demo ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-table text-warning-ink">
              <span>
                <strong>Demonstration dataset active:</strong> UrbanNest Realty
                leads and properties are fictional Hyderabad records stored in
                PostgreSQL.
              </span>
              <Link href="/settings" className="font-medium underline">
                View integration status
              </Link>
            </div>
          ) : null}

          <MetricStrip
            items={[
              {
                label: "Active leads (30d)",
                value: analytics.kpis.total_leads,
                href: "/leads",
              },
              {
                label: "Qualified or further",
                value: analytics.kpis.qualified_leads,
                href: "/leads",
              },
              {
                label: "Follow-ups due / overdue",
                value:
                  analytics.kpis.followups_due_today +
                  analytics.kpis.overdue_followups,
                href: "/follow-ups",
              },
              {
                label: "Awaiting approval",
                value: analytics.kpis.pending_approvals,
                href: "/follow-ups",
              },
              {
                label: "Open handoffs",
                value: analytics.kpis.open_handoffs,
                href: "/handoffs",
              },
            ]}
          />

          <MemoryStory
            lead={storyLead}
            history={
              storyLead ? mapRequirementHistory(storyLead.requirement_history || []) : []
            }
            isDemoWorkspace={Boolean(organization?.is_demo)}
          />

          <div className="grid items-start gap-6 lg:grid-cols-2">
            <Card
              title="Needs your approval"
              action={
                <Link className="link text-table" href="/follow-ups">
                  All follow-ups
                </Link>
              }
              flush
            >
              {pendingTasks.length === 0 ? (
                <EmptyState
                  title="Nothing waiting"
                  hint="Drafted follow-ups requiring review appear here."
                />
              ) : (
                <ul className="divide-y divide-line">
                  {pendingTasks.map((t) => (
                    <li
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-ink">
                          {t.lead_name ? `${t.lead_name}: ` : ""}
                          {t.title}
                        </p>
                        <p className="truncate text-table text-muted">{t.reason}</p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() =>
                          void act(async () => {
                            await apiFetch(`/api/v1/followups/${t.id}/action`, {
                              method: "POST",
                              body: JSON.stringify({ action: "approve" }),
                            });
                            await load();
                          }, "Follow-up approved")
                        }
                      >
                        Approve
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card
              title="High-priority leads"
              action={
                <Link className="link text-table" href="/leads">
                  All leads
                </Link>
              }
              flush
            >
              {highPriorityLeads.length === 0 ? (
                <EmptyState title="No high-priority leads" />
              ) : (
                <ul className="divide-y divide-line">
                  {highPriorityLeads.map((l) => (
                    <li key={l.id}>
                      <Link
                        href={`/leads/${l.id}`}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-canvas sm:px-5"
                      >
                        <UserAvatar name={l.full_name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-ink">
                            {l.full_name}
                          </span>
                          <span className="block truncate text-table text-muted">
                            {l.bedrooms ? `${l.bedrooms} BHK` : "BHK TBD"} in{" "}
                            {l.preferred_location || "Area TBD"}
                          </span>
                        </span>
                        <LeadStatusBadge status={l.status} />
                        <span
                          className="w-8 text-right font-semibold tabular-nums text-ink"
                          title="Qualification score"
                        >
                          {l.qualification_score}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card
              title="Sales pipeline"
              action={
                <Link className="link text-table" href="/analytics">
                  Analytics
                </Link>
              }
            >
              {pipeline.length === 0 ? (
                <EmptyState title="No pipeline records" />
              ) : (
                <ul className="space-y-2.5">
                  {pipeline.map((p) => (
                    <li
                      key={p.status}
                      className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-3 text-table"
                    >
                      <span className="truncate text-ink">
                        {leadStatusLabel(p.status)}
                      </span>
                      <span className="h-2 rounded bg-canvas">
                        <span
                          className="block h-2 rounded bg-accent"
                          style={{ width: `${(p.count / maxStage) * 100}%` }}
                        />
                      </span>
                      <span className="text-right tabular-nums text-ink">
                        {p.count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-4 border-t border-line pt-3 text-table text-muted">
                {analytics.kpis.qualified_leads} of {analytics.kpis.total_leads}{" "}
                leads qualified or further · {analytics.kpis.memory_ops_success}{" "}
                Hindsight ops OK
                {analytics.kpis.memory_ops_failed > 0
                  ? `, ${analytics.kpis.memory_ops_failed} failed`
                  : ""}
                .
              </p>
            </Card>

            <Card title="Recent activity">
              {activity.length === 0 ? (
                <EmptyState
                  title="No agent runs yet"
                  hint="Send a message in Conversations to see qualification and memory activity."
                />
              ) : (
                <Timeline
                  items={activity.map((a) => {
                    const name = a.lead_id ? leadNameMap.get(a.lead_id) : undefined;
                    return {
                      id: a.id,
                      memory: a.memory_used,
                      meta: `${dayTime(a.created_at)}${a.provider ? ` · ${a.provider}` : ""}`,
                      title: (
                        <>
                          {a.lead_id && name ? (
                            <>
                              <Link
                                href={`/leads/${a.lead_id}`}
                                className="font-medium text-ink hover:underline"
                              >
                                {name}
                              </Link>
                              {": "}
                            </>
                          ) : (
                            <span className="font-medium text-ink">
                              {humanize(a.action_type)}:{" "}
                            </span>
                          )}
                          <span className="text-muted">{a.summary}</span>
                        </>
                      ),
                    };
                  })}
                />
              )}
            </Card>
          </div>

          <section
            aria-label="System status"
            className="flex flex-wrap items-center gap-x-8 gap-y-2 border-t border-line pt-4"
          >
            <h2 className="text-table font-semibold text-ink">System status</h2>
            {healthItems.map((h) => (
              <StatusIndicator
                key={h.name}
                ok={h.ok}
                label={`${h.name}: ${h.statusLabel}`}
              />
            ))}
            <Link href="/settings" className="link text-table">
              Details
            </Link>
          </section>
        </>
      )}
    </AppShell>
  );
}
