"use client";

import Link from "next/link";
import { useState } from "react";

import { Button, Card, PriorityBadge, SafeRichText, StatusBadge } from "@/components/ui/core";
import { ConfirmationDialog, Modal, useAction } from "@/components/ui/overlay";
import { apiFetch } from "@/lib/api";
import { followupStatusLabel, followupStatusTone } from "@/lib/mappers";
import type { FollowupTask, Lead } from "@/lib/types";
import { humanize } from "@/lib/utils";
import { dayTime } from "@/lib/utils/format";

const CONFIRM = {
  approve: {
    title: "Approve this follow-up?",
    body: "It will be scheduled for sending within your workspace contact frequency policy.",
    label: "Approve",
    action: "approve",
    done: "Follow-up approved",
  },
  reject: {
    title: "Reject this follow-up?",
    body: "It will be cancelled and will not be sent.",
    label: "Reject",
    action: "reject",
    done: "Follow-up rejected",
  },
  cancel: {
    title: "Cancel this follow-up?",
    body: "The scheduled message will not be sent.",
    label: "Cancel follow-up",
    action: "cancel",
    done: "Follow-up cancelled",
  },
  complete: {
    title: "Mark follow-up completed?",
    body: "Use this when the outreach was handled manually.",
    label: "Mark complete",
    action: "complete",
    done: "Marked completed",
  },
  retry: {
    title: "Retry this follow-up?",
    body: "It returns to the scheduled queue for another attempt.",
    label: "Retry",
    action: "approve",
    done: "Queued for retry",
  },
} as const;

export function FollowUpCard({
  item,
  lead,
  onChanged,
}: {
  item: FollowupTask;
  lead?: Lead;
  onChanged: () => void;
}) {
  const [ask, setAsk] = useState<keyof typeof CONFIRM>();
  const [edit, setEdit] = useState<"draft" | "time">();
  const [value, setValue] = useState("");
  const act = useAction();

  const runAction = async (payload: Record<string, unknown>, done: string) => {
    const ok = await act(
      () =>
        apiFetch(`/api/v1/followups/${item.id}/action`, {
          method: "POST",
          body: JSON.stringify(payload),
        }),
      done
    );
    if (ok) {
      setEdit(undefined);
      onChanged();
    }
  };

  const optedOut = Boolean(lead?.opted_out);
  const open = item.status === "pending_approval" || item.status === "scheduled";

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-table text-muted">
            <Link href={`/leads/${item.lead_id}`} className="link">
              {item.lead_name || lead?.full_name || "Unknown prospect"}
            </Link>
            {" · "}
            {humanize(item.channel)}
          </p>
          <h2 className="text-section font-semibold text-ink">{item.title}</h2>
        </div>
        <span className="flex flex-wrap gap-1.5">
          {optedOut ? <StatusBadge tone="danger">Opted out</StatusBadge> : null}
          <PriorityBadge priority={item.priority} />
          <StatusBadge tone={followupStatusTone(item.status)}>
            {followupStatusLabel(item.status)}
          </StatusBadge>
        </span>
      </div>

      <p className="mt-2 text-body text-muted">{item.reason}</p>

      {item.suggested_message ? (
        <blockquote className="mt-3 rounded-md bg-canvas p-3 text-body text-ink">
          <SafeRichText text={item.suggested_message} />
        </blockquote>
      ) : null}

      {item.last_error ? (
        <p className="mt-2 text-label text-danger">{item.last_error}</p>
      ) : null}

      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-table">
        <div>
          <dt className="inline text-muted">Scheduled for: </dt>
          <dd className="inline text-ink">{dayTime(item.scheduled_for)}</dd>
        </div>
        {lead?.last_contacted_at ? (
          <div>
            <dt className="inline text-muted">Last contact: </dt>
            <dd className="inline text-ink">{dayTime(lead.last_contacted_at)}</dd>
          </div>
        ) : null}
        {item.assigned_exec_name ? (
          <div>
            <dt className="inline text-muted">Executive: </dt>
            <dd className="inline text-ink">{item.assigned_exec_name}</dd>
          </div>
        ) : null}
      </dl>

      {open || item.status === "failed" ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {item.status === "pending_approval" ? (
            <Button
              variant="primary"
              disabled={optedOut}
              onClick={() => setAsk("approve")}
            >
              Approve
            </Button>
          ) : null}
          {open ? (
            <Button
              disabled={optedOut}
              onClick={() => {
                setValue(item.suggested_message || "");
                setEdit("draft");
              }}
            >
              Edit draft
            </Button>
          ) : null}
          {open ? (
            <Button
              disabled={optedOut}
              onClick={() => {
                setValue(item.scheduled_for.slice(0, 16));
                setEdit("time");
              }}
            >
              Reschedule
            </Button>
          ) : null}
          {item.status === "scheduled" ? (
            <Button onClick={() => setAsk("complete")}>Mark Complete</Button>
          ) : null}
          {item.status === "pending_approval" ? (
            <Button variant="danger" onClick={() => setAsk("reject")}>
              Reject
            </Button>
          ) : null}
          {item.status === "scheduled" ? (
            <Button variant="danger" onClick={() => setAsk("cancel")}>
              Cancel
            </Button>
          ) : null}
          {item.status === "failed" ? (
            <Button disabled={optedOut} onClick={() => setAsk("retry")}>
              Retry
            </Button>
          ) : null}
        </div>
      ) : null}

      <ConfirmationDialog
        open={Boolean(ask)}
        onClose={() => setAsk(undefined)}
        title={ask ? CONFIRM[ask].title : ""}
        body={ask ? CONFIRM[ask].body : ""}
        confirmLabel={ask ? CONFIRM[ask].label : ""}
        danger={ask === "reject" || ask === "cancel"}
        onConfirm={() =>
          ask ? runAction({ action: CONFIRM[ask].action }, CONFIRM[ask].done) : undefined
        }
      />

      <Modal
        open={Boolean(edit)}
        onClose={() => setEdit(undefined)}
        title={edit === "time" ? "Reschedule follow-up" : "Edit suggested draft"}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (edit === "draft") {
              void runAction(
                {
                  action: "reschedule",
                  scheduled_for: item.scheduled_for,
                  edited_message: value.trim(),
                },
                "Draft saved"
              );
            } else {
              void runAction(
                {
                  action: "reschedule",
                  scheduled_for: new Date(value).toISOString(),
                },
                "Schedule updated"
              );
            }
          }}
        >
          <label className="block text-table font-medium text-ink">
            {edit === "time" ? "Send at" : "Message draft"}
            {edit === "time" ? (
              <input
                type="datetime-local"
                required
                className="field mt-1"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            ) : (
              <textarea
                rows={5}
                required
                className="field mt-1"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            )}
          </label>
          <div className="mt-4 flex justify-end gap-2">
            <Button onClick={() => setEdit(undefined)}>Cancel</Button>
            <Button type="submit" variant="primary">
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
