"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { MemoryEvidencePanel } from "@/components/memory/MemoryEvidencePanel";
import { RequirementThread } from "@/components/memory/RequirementThread";
import { Button, StatusBadge, buttonClass } from "@/components/ui/core";
import { ConfirmationDialog, useAction } from "@/components/ui/overlay";
import { apiFetch } from "@/lib/api";
import { mapMemoryFacts, mapRequirementHistory } from "@/lib/mappers";
import type {
  FollowupTask,
  LeadDetail,
  PropertyMatch,
  TimelineData,
} from "@/lib/types";
import { humanize } from "@/lib/utils";
import { lakhFromInr } from "@/lib/utils/format";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 border-t border-line pt-3">
      <h3 className="text-table font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

export function BuyerContext({
  lead,
  conversationId,
  refreshKey = 0,
  onHandoffCreated,
}: {
  lead: LeadDetail;
  conversationId?: string;
  refreshKey?: number;
  onHandoffCreated?: () => void;
}) {
  const [timeline, setTimeline] = useState<TimelineData | null>(null);
  const [timelineErr, setTimelineErr] = useState<string | null>(null);
  const [followups, setFollowups] = useState<FollowupTask[]>([]);
  const [matches, setMatches] = useState<PropertyMatch[]>([]);
  const [contextErr, setContextErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const act = useAction();

  const loadContext = useCallback(async () => {
    setLoading(true);
    setTimelineErr(null);
    setContextErr(null);
    const [memRes, fRes, mRes] = await Promise.allSettled([
      apiFetch<TimelineData>(`/api/v1/memory/leads/${lead.id}/timeline`),
      apiFetch<FollowupTask[]>(`/api/v1/followups?lead_id=${lead.id}`),
      apiFetch<PropertyMatch[]>(`/api/v1/properties/match/${lead.id}?limit=2`),
    ]);

    if (memRes.status === "fulfilled") {
      setTimeline(memRes.value);
    } else {
      setTimeline(null);
      setTimelineErr(
        memRes.reason instanceof Error
          ? memRes.reason.message
          : "Could not load Hindsight memory."
      );
    }

    if (fRes.status === "fulfilled") setFollowups(fRes.value);
    if (mRes.status === "fulfilled") setMatches(mRes.value);
    if (fRes.status === "rejected" || mRes.status === "rejected") {
      setContextErr("Some follow-up or property context could not be loaded.");
    }
    setLoading(false);
  }, [lead.id]);

  useEffect(() => {
    void loadContext();
  }, [loadContext, refreshKey]);

  const history = mapRequirementHistory(lead.requirement_history || []);
  const openTasks = followups.filter(
    (f) => f.status !== "completed" && f.status !== "cancelled"
  );
  const memories = timeline ? mapMemoryFacts(timeline.memories).slice(0, 3) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-table font-semibold text-ink">Current requirements</h2>
        <StatusBadge tone="accent">Score {lead.qualification_score}/100</StatusBadge>
      </div>

      <RequirementThread lead={lead} history={history} compact />

      <Block title="Recalled memories">
        {loading ? (
          <p className="text-table text-muted">Loading memory…</p>
        ) : timelineErr ? (
          <p className="text-table text-warning-ink">{timelineErr}</p>
        ) : timeline && timeline.hindsight_status !== "success" ? (
          <p className="text-table text-warning-ink">
            Hindsight {humanize(timeline.hindsight_status)}
            {timeline.hindsight_error ? `: ${timeline.hindsight_error}` : "."}
          </p>
        ) : (
          <MemoryEvidencePanel memories={memories} />
        )}
        <Link href={`/memory?leadId=${lead.id}`} className="link text-table">
          All memories
        </Link>
      </Block>

      <Block title="Open follow-ups & promises">
        {loading ? (
          <p className="text-table text-muted">Loading…</p>
        ) : openTasks.length === 0 ? (
          <p className="text-table text-muted">None open.</p>
        ) : (
          <ul className="space-y-1 text-table text-ink">
            {openTasks.slice(0, 3).map((t) => (
              <li key={t.id}>• {t.title}</li>
            ))}
          </ul>
        )}
      </Block>

      <Block title="Recommended properties">
        {loading ? (
          <p className="text-table text-muted">Loading…</p>
        ) : matches.length === 0 ? (
          <p className="text-table text-muted">No stored matches yet.</p>
        ) : (
          <ul className="space-y-1.5 text-table text-ink">
            {matches.map((m) => (
              <li key={m.property.id}>
                <span className="font-medium">{m.property.name}</span>,{" "}
                {m.property.location}. From {lakhFromInr(m.property.price_min_inr)}
                {!m.within_budget ? (
                  <span className="text-warning-ink"> (above budget)</span>
                ) : null}
                .
              </li>
            ))}
          </ul>
        )}
        {contextErr ? (
          <p className="text-label text-warning-ink">{contextErr}</p>
        ) : null}
        <Link href={`/properties?leadId=${lead.id}`} className="link text-table">
          Compare matches
        </Link>
      </Block>

      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <Button variant="primary" onClick={() => setConfirmOpen(true)}>
          Hand off to a person
        </Button>
        <Link href={`/leads/${lead.id}`} className={buttonClass("secondary")}>
          Full profile
        </Link>
      </div>

      <ConfirmationDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={`Hand off ${lead.full_name}?`}
        body="A sales executive will receive this buyer with their requirements, history, Hindsight context, and open follow-ups."
        confirmLabel="Create handoff"
        onConfirm={async () => {
          const ok = await act(
            () =>
              apiFetch("/api/v1/handoffs", {
                method: "POST",
                body: JSON.stringify({
                  lead_id: lead.id,
                  conversation_id: conversationId || undefined,
                  trigger_type: "manual_escalation",
                  trigger_reason: "Escalated from conversation workspace for human takeover.",
                  priority: "high",
                }),
              }),
            "Handoff created"
          );
          if (ok && onHandoffCreated) onHandoffCreated();
        }}
      />
    </div>
  );
}
