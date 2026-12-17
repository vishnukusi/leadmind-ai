"use client";

import { useEffect, useRef } from "react";

import { AIActivityIndicator } from "@/components/memory/AIActivityIndicator";
import { SafeRichText } from "@/components/ui/core";
import { mapMessageEvidence } from "@/lib/mappers";
import type { Message } from "@/lib/types";
import { humanize } from "@/lib/utils";
import { cx, dayTime } from "@/lib/utils/format";

export function MessageList({
  conversationId,
  messages,
}: {
  conversationId: string;
  messages: Message[];
}) {
  const listRef = useRef<HTMLOListElement>(null);

  // Scroll only the message pane to the latest message without shifting the page.
  useEffect(() => {
    const pane = listRef.current?.closest<HTMLElement>("[data-scroll]");
    if (pane) pane.scrollTop = pane.scrollHeight;
  }, [conversationId, messages.length]);

  if (!messages.length) {
    return (
      <p className="py-10 text-center text-table text-muted">
        No messages in this thread yet. Send a message below to start qualification.
      </p>
    );
  }

  return (
    <ol ref={listRef} className="space-y-4">
      {messages.map((m) => {
        const isProspect = m.sender_type === "prospect";
        const isExec = m.sender_type === "human_exec";
        const senderLabel = m.sender_name || (isProspect ? "Buyer" : isExec ? "Sales executive" : "LeadMind agent");
        const evidence = isProspect ? [] : mapMessageEvidence(m);
        return (
          <li
            key={m.id}
            className={cx("flex flex-col gap-1", isProspect ? "items-start" : "items-end")}
          >
            <div
              className={cx(
                "max-w-[min(36rem,90%)] whitespace-pre-wrap break-words rounded-lg px-3.5 py-2.5 text-body",
                isProspect
                  ? "bg-slate-100 text-ink"
                  : isExec
                    ? "bg-ink text-white"
                    : "bg-accent-soft text-ink"
              )}
            >
              <SafeRichText text={m.content} />
            </div>
            <p className="text-label text-muted">
              {senderLabel}, {dayTime(m.created_at)}
              {m.delivery_status ? ` · ${humanize(m.delivery_status)}` : ""}
            </p>
            {evidence.length > 0 ? <AIActivityIndicator evidence={evidence} /> : null}
          </li>
        );
      })}
    </ol>
  );
}
