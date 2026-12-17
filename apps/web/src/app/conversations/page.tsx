"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, Brain, Plus, Send } from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { AppShell } from "@/components/layout/AppShell";
import { BuyerContext } from "@/components/leads/BuyerContext";
import { MessageList } from "@/components/leads/MessageList";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
} from "@/components/ui/core";
import { Modal, useAction } from "@/components/ui/overlay";
import { apiFetch } from "@/lib/api";
import { genericStatusTone } from "@/lib/mappers";
import type { Conversation, ConversationDetail, Lead, LeadDetail } from "@/lib/types";
import { formatRelative, humanize } from "@/lib/utils";
import { cx } from "@/lib/utils/format";

function ConversationsWorkspace() {
  const params = useSearchParams();
  const initialConvId = params.get("id");
  const initialLeadId = params.get("leadId") || params.get("lead");
  const { user } = useAuth();
  const act = useAction();

  const [convs, setConvs] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialConvId);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [lead, setLead] = useState<LeadDetail | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [messageText, setMessageText] = useState("");
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [senderType, setSenderType] = useState<"prospect" | "human_exec">("prospect");
  const [sending, setSending] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newLeadId, setNewLeadId] = useState("");
  const [contextRefreshKey, setContextRefreshKey] = useState(0);

  const loadList = useCallback(async () => {
    try {
      const [cList, lList] = await Promise.all([
        apiFetch<Conversation[]>("/api/v1/conversations"),
        apiFetch<{ items: Lead[] }>("/api/v1/leads?page_size=100"),
      ]);
      setConvs(cList);
      setLeads(lList.items);
      setSelectedId((prev) => {
        if (prev) return prev;
        if (initialLeadId) {
          const matchByLead = cList.find((c) => c.lead_id === initialLeadId);
          if (matchByLead) return matchByLead.id;
        }
        return cList[0]?.id ?? null;
      });
      if (lList.items[0]) {
        setNewLeadId((prev) => prev || lList.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load conversations.");
    } finally {
      setLoading(false);
    }
  }, [initialLeadId]);

  const loadDetail = useCallback(async (cid: string) => {
    try {
      const d = await apiFetch<ConversationDetail>(`/api/v1/conversations/${cid}`);
      setDetail(d);
      const ld = await apiFetch<LeadDetail>(`/api/v1/leads/${d.lead_id}`);
      setLead(ld);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load thread.");
    }
  }, []);

  useEffect(() => {
    if (user) void loadList();
  }, [user, loadList]);

  useEffect(() => {
    if (user && selectedId) void loadDetail(selectedId);
  }, [user, selectedId, loadDetail]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !messageText.trim()) return;
    setSending(true);
    setWarnings([]);
    setError(null);
    try {
      const res = await apiFetch<{ warnings: string[]; memory_status: string }>(
        `/api/v1/conversations/${selectedId}/messages`,
        {
          method: "POST",
          body: JSON.stringify({
            content: messageText.trim(),
            memory_enabled: memoryEnabled,
            auto_reply: senderType === "prospect",
            sender_type: senderType,
          }),
        }
      );
      setMessageText("");
      setWarnings(res.warnings || []);
      await Promise.all([loadDetail(selectedId), loadList()]);
      setContextRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  }

  async function createConversation() {
    if (!newLeadId) return;
    await act(async () => {
      const conv = await apiFetch<Conversation>("/api/v1/conversations", {
        method: "POST",
        body: JSON.stringify({ lead_id: newLeadId, channel: "simulated" }),
      });
      setNewOpen(false);
      setSelectedId(conv.id);
      await loadList();
    }, "Simulated thread created");
  }

  return (
    <AppShell>
      <PageHeader
        title="Conversations"
        description="Simulated messaging channel for live qualification, Hindsight recall, and escalations."
        actions={
          <Button variant="primary" onClick={() => setNewOpen(true)}>
            <Plus className="size-4" aria-hidden /> New Conversation
          </Button>
        }
      />

      {error ? <ErrorState message={error} retry={() => void loadList()} /> : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Threads */}
          <Card flush className="overflow-hidden xl:col-span-3">
            <header className="border-b border-line px-4 py-2.5 text-table font-semibold text-ink">
              Threads ({convs.length})
            </header>
            {convs.length === 0 ? (
              <EmptyState title="No threads yet" hint="Start a simulated conversation." />
            ) : (
              <ul className="max-h-[300px] divide-y divide-line overflow-y-auto scrollbar-thin xl:max-h-[650px]">
                {convs.map((c) => {
                  const active = selectedId === c.id;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(c.id);
                          setWarnings([]);
                        }}
                        className={cx(
                          "w-full px-4 py-3 text-left transition-colors hover:bg-canvas",
                          active && "bg-accent-soft"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-ink">
                            {c.lead_name || "Prospect"}
                          </span>
                          <span className="shrink-0 text-label text-muted">
                            {formatRelative(c.last_message_at || c.created_at)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-table text-muted">
                          {c.last_message_preview || "No messages yet"}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <StatusBadge tone={genericStatusTone(c.status)}>
                            {humanize(c.status)}
                          </StatusBadge>
                          <StatusBadge>{humanize(c.channel)}</StatusBadge>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Message thread */}
          <Card flush className="flex min-h-[540px] flex-col overflow-hidden xl:col-span-6 xl:h-[700px]">
            {!detail ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <EmptyState
                  title="Select a conversation"
                  hint="Choose a thread on the left or start a new simulated chat."
                />
              </div>
            ) : (
              <>
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-section font-semibold text-ink">
                      {detail.lead_name}
                    </h2>
                    <p className="text-label text-muted">
                      {detail.subject || "Qualification thread"} · Simulated demo channel
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {detail.status === "handed_off" ? (
                      <Link href="/handoffs" className="link text-label">
                        View Briefing →
                      </Link>
                    ) : null}
                    <StatusBadge tone={genericStatusTone(detail.status)}>
                      {humanize(detail.status)}
                    </StatusBadge>
                  </div>
                </header>

                <div
                  data-scroll
                  className="flex-1 overflow-y-auto bg-canvas/60 p-4 scrollbar-thin"
                >
                  <MessageList
                    conversationId={detail.id}
                    messages={detail.messages}
                  />
                </div>

                {warnings.length > 0 ? (
                  <div className="space-y-1 border-t border-amber-200 bg-amber-50 px-4 py-2 text-label text-warning-ink">
                    {warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        <span className="break-words">{w}</span>
                      </div>
                    ))}
                    {warnings.some(
                      (w) =>
                        w.includes("HTTP 429") || w.includes("LLM provider failure")
                    ) ? (
                      <p className="pl-5 text-label">
                        Your message was saved safely. If Groq is rate-limited
                        (free tier: 1,000 OTPM), wait ~20–25 seconds and retry.
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <form
                  onSubmit={handleSend}
                  className="border-t border-line bg-surface p-3"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-md border border-line bg-canvas p-0.5">
                      <button
                        type="button"
                        onClick={() => setSenderType("prospect")}
                        className={cx(
                          "rounded px-2.5 py-1 text-label font-medium",
                          senderType === "prospect"
                            ? "bg-surface text-ink"
                            : "text-muted hover:text-ink"
                        )}
                      >
                        Simulate Prospect
                      </button>
                      <button
                        type="button"
                        onClick={() => setSenderType("human_exec")}
                        className={cx(
                          "rounded px-2.5 py-1 text-label font-medium",
                          senderType === "human_exec"
                            ? "bg-surface text-ink"
                            : "text-muted hover:text-ink"
                        )}
                      >
                        Send as Sales Exec
                      </button>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-label font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={memoryEnabled}
                        onChange={(e) => setMemoryEnabled(e.target.checked)}
                        className="size-4 rounded border-line text-memory"
                      />
                      <Brain className="size-3.5 text-memory" aria-hidden />
                      Memory {memoryEnabled ? "ON" : "OFF"}
                    </label>
                  </div>

                  <div className="flex gap-2">
                    <input
                      className="field flex-1"
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                      placeholder={
                        senderType === "prospect"
                          ? "Try: 'Actually switch to Kokapet, budget 85 lakh, show options and schedule a visit'"
                          : "Send a manual executive reply..."
                      }
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={sending || !messageText.trim()}
                    >
                      <Send className="size-4" aria-hidden />
                      {sending ? "Sending…" : "Send"}
                    </Button>
                  </div>
                </form>
              </>
            )}
          </Card>

          {/* Right Buyer Context */}
          <Card className="xl:col-span-3">
            {lead ? (
              <BuyerContext
                lead={lead}
                conversationId={detail?.id}
                refreshKey={contextRefreshKey}
                onHandoffCreated={() => {
                  if (selectedId) void loadDetail(selectedId);
                  void loadList();
                }}
              />
            ) : (
              <p className="text-table text-muted">
                Select a thread to inspect live buyer requirements, Hindsight
                memories, and matching properties.
              </p>
            )}
          </Card>
        </div>
      )}

      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="Start Simulated Conversation"
      >
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-table font-medium text-ink">
              Prospect
            </span>
            <select
              className="field"
              value={newLeadId}
              onChange={(e) => setNewLeadId(e.target.value)}
            >
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name} ({l.preferred_location || "Area TBD"})
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => void createConversation()}>
              Start Thread
            </Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}

export default function ConversationsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-content p-6">
          <LoadingSkeleton rows={6} />
        </div>
      }
    >
      <ConversationsWorkspace />
    </Suspense>
  );
}
