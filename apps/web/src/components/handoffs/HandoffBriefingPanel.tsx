"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { MemoryEvidencePanel } from "@/components/memory/MemoryEvidencePanel";
import { ChangeLine, RequirementThread } from "@/components/memory/RequirementThread";
import { Button, Card, SafeRichText, buttonClass } from "@/components/ui/core";
import { useAction } from "@/components/ui/overlay";
import { apiFetch } from "@/lib/api";
import { formatHistoryValue, mapMemoryFacts, mapRequirementHistory } from "@/lib/mappers";
import type { Handoff, HandoffBriefing, LeadDetail, SalesExec } from "@/lib/types";
import { humanize } from "@/lib/utils";
import { dayTime } from "@/lib/utils/format";

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-4">
      <h3 className="mb-2 text-section font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

export function HandoffBriefingPanel({
  handoff,
  execs,
  onUpdated,
}: {
  handoff: Handoff;
  execs: SalesExec[];
  onUpdated: (updated: Handoff) => void;
}) {
  const [leadDetail, setLeadDetail] = useState<LeadDetail | null>(null);
  const [notes, setNotes] = useState(handoff.executive_notes || "");
  const act = useAction();

  useEffect(() => {
    setNotes(handoff.executive_notes || "");
    let cancelled = false;
    apiFetch<LeadDetail>(`/api/v1/leads/${handoff.lead_id}`)
      .then((d) => {
        if (!cancelled) setLeadDetail(d);
      })
      .catch(() => {
        if (!cancelled) setLeadDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [handoff.id, handoff.lead_id, handoff.executive_notes]);

  const update = async (patch: Record<string, unknown>, message: string) => {
    await act(async () => {
      const updated = await apiFetch<Handoff>(`/api/v1/handoffs/${handoff.id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      onUpdated(updated);
    }, message);
  };

  const brief = (handoff.briefing_json || {}) as HandoffBriefing;
  const changes = brief.requirement_changes || [];
  const memoryViews = mapMemoryFacts(
    (brief.relevant_memory || [])
      .filter((m) => Boolean(m.text))
      .map((m, i) => ({
        id: `brief-mem-${i}`,
        text: m.text || "",
        type: m.type || "recalled",
        timestamp: m.timestamp ?? null,
      }))
  );

  return (
    <Card
      title={`Briefing: ${handoff.lead_name || "Prospect"}`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Assign executive"
            value={handoff.assigned_exec_id || ""}
            onChange={(e) =>
              void update(
                { assigned_exec_id: e.target.value || null, status: "assigned" },
                "Executive assigned"
              )
            }
            className="field h-9 w-auto pr-8 text-table"
          >
            <option value="">Assign executive...</option>
            {execs.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.display_name}
              </option>
            ))}
          </select>
          <select
            aria-label="Handoff status"
            value={handoff.status}
            onChange={(e) =>
              void update({ status: e.target.value }, `Status set to ${humanize(e.target.value)}`)
            }
            className="field h-9 w-auto pr-8 text-table"
          >
            {(["open", "assigned", "in_progress", "resolved"] as const).map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </select>
          <Link href={`/leads/${handoff.lead_id}`} className="link text-table">
            Profile
          </Link>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-label text-muted">
          Trigger: {humanize(handoff.trigger_type)} · Created {dayTime(handoff.created_at)}
        </p>

        <div className="rounded-md bg-accent-soft p-4">
          <h3 className="text-table font-semibold text-accent-hover">
            Recommended next action
          </h3>
          <div className="mt-1 text-section font-semibold text-ink">
            <SafeRichText
              text={brief.recommended_next_action || handoff.trigger_reason}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {handoff.status !== "in_progress" && handoff.status !== "resolved" ? (
              <Button
                variant="primary"
                onClick={() =>
                  void update({ status: "in_progress" }, "Handoff accepted")
                }
              >
                Accept handoff
              </Button>
            ) : null}
            {handoff.status !== "resolved" ? (
              <Button
                onClick={() =>
                  void update({ status: "resolved" }, "Handoff resolved")
                }
              >
                Mark resolved
              </Button>
            ) : null}
            <Link
              href={`/conversations?leadId=${handoff.lead_id}`}
              className={buttonClass("secondary")}
            >
              Open conversation
            </Link>
          </div>
        </div>

        <Part title="Current requirements">
          {leadDetail ? (
            <RequirementThread
              lead={leadDetail}
              history={mapRequirementHistory(leadDetail.requirement_history || [])}
            />
          ) : (
            <dl className="grid grid-cols-2 gap-3 text-table md:grid-cols-3">
              {Object.entries(brief.current_requirements || {}).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-label text-muted">{humanize(k)}</dt>
                  <dd className="font-medium text-ink">
                    {Array.isArray(v) ? v.join(", ") || "—" : String(v ?? "—")}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </Part>

        <Part title="Requirement Changes (Evolution Preserved)">
          {changes.length === 0 ? (
            <p className="text-body text-muted">No requirement revisions recorded.</p>
          ) : (
            <ul className="space-y-1.5 text-body">
              {changes.slice(0, 6).map((ch, idx) => (
                <li key={`${ch.field}-${idx}`}>
                  <span className="text-muted">{humanize(ch.field)}: </span>
                  <ChangeLine
                    from={formatHistoryValue(ch.field, ch.from) ?? "Unset"}
                    to={formatHistoryValue(ch.field, ch.to) ?? "Cleared"}
                  />
                </li>
              ))}
            </ul>
          )}
        </Part>

        <div className="grid gap-4 md:grid-cols-2">
          <Part title="Pending promises">
            {(brief.promises_pending || []).length === 0 ? (
              <p className="text-body text-muted">None open.</p>
            ) : (
              <ul className="list-disc space-y-1 pl-4 text-body text-ink">
                {brief.promises_pending?.map((p, i) => <li key={i}>{p}</li>)}
              </ul>
            )}
          </Part>
          <Part title="Site visit">
            <p className="text-body text-ink">
              {brief.site_visit_status || "Not scheduled"}
            </p>
          </Part>
        </div>

        <Part title="Recalled Hindsight memory">
          <MemoryEvidencePanel
            memories={memoryViews.slice(0, 5)}
            empty="No Hindsight facts attached to this briefing."
          />
        </Part>

        {(brief.conversation_summary || []).length > 0 ? (
          <Part title="Conversation summary">
            <div className="max-w-[75ch] space-y-1.5 rounded-md bg-canvas p-3 text-body text-ink">
              {brief.conversation_summary?.map((line, i) => (
                <div key={i}>
                  <SafeRichText text={line} />
                </div>
              ))}
            </div>
          </Part>
        ) : null}

        <Part title="Salesperson notes">
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Record negotiation notes, confirmed visit slot, or customer feedback..."
            className="field"
          />
          <div className="mt-2 flex justify-end">
            <Button
              onClick={() =>
                void update({ executive_notes: notes }, "Notes saved")
              }
            >
              Save notes
            </Button>
          </div>
        </Part>
      </div>
    </Card>
  );
}
