"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, BrainCircuit, Plus, Send } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/components/auth-provider";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Modal,
  PageHeader,
  SafeRichText,
} from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { Conversation, ConversationDetail, Lead } from "@/lib/types";
import { formatDateTime, formatINR, formatRelative, humanize } from "@/lib/utils";

function ConversationsWorkspace() {
  const params = useSearchParams();
  const initialId = params.get("id");
  const { user } = useAuth();

  const [convs, setConvs] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialId);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [lead, setLead] = useState<Lead | null>(null);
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

  const loadList = useCallback(async () => {
    try {
      const [cList, lList] = await Promise.all([
        apiFetch<Conversation[]>("/api/v1/conversations"),
        apiFetch<{ items: Lead[] }>("/api/v1/leads?page_size=100"),
      ]);
      setConvs(cList);
      setLeads(lList.items);
      if (!selectedId && cList.length > 0) setSelectedId(cList[0].id);
      if (!newLeadId && lList.items.length > 0) setNewLeadId(lList.items[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load conversations.");
    } finally {
      setLoading(false);
    }
  }, [selectedId, newLeadId]);

  const loadDetail = useCallback(async (cid: string) => {
    try {
      const d = await apiFetch<ConversationDetail>(`/api/v1/conversations/${cid}`);
      setDetail(d);
      const ld = await apiFetch<Lead>(`/api/v1/leads/${d.lead_id}`);
      setLead(ld);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load thread.");
    }
  }, []);

  useEffect(() => {
    if (user) loadList();
  }, [user, loadList]);

  useEffect(() => {
    if (user && selectedId) loadDetail(selectedId);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  }

  async function createConversation() {
    if (!newLeadId) return;
    try {
      const conv = await apiFetch<Conversation>("/api/v1/conversations", {
        method: "POST",
        body: JSON.stringify({ lead_id: newLeadId, channel: "simulated" }),
      });
      setNewOpen(false);
      setSelectedId(conv.id);
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create conversation.");
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Conversations"
        description="Simulated messaging channel for live qualification, memory recall, and escalations."
        actions={
          <Button size="sm" onClick={() => setNewOpen(true)}>
            <Plus className="h-4 w-4" /> New Conversation
          </Button>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      ) : null}

      {loading ? (
        <LoadingState label="Loading inbox..." />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Conversation list */}
          <Card className="overflow-hidden lg:col-span-3">
            <div className="border-b border-slate-100 px-3.5 py-2.5 text-xs font-semibold text-slate-700">
              Threads ({convs.length})
            </div>
            <div className="max-h-[640px] divide-y divide-slate-100 overflow-y-auto scrollbar-thin">
              {convs.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setSelectedId(c.id);
                    setWarnings([]);
                  }}
                  className={`w-full px-3.5 py-3 text-left transition-colors hover:bg-slate-50 ${
                    selectedId === c.id ? "bg-indigo-50/70" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {c.lead_name || "Prospect"}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {formatRelative(c.last_message_at || c.created_at)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {c.last_message_preview || "No messages yet"}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <Badge status={c.status}>{humanize(c.status)}</Badge>
                    <Badge>{c.channel}</Badge>
                  </div>
                </button>
              ))}
            </div>
          </Card>

          {/* Message thread */}
          <Card className="flex h-[680px] flex-col overflow-hidden lg:col-span-6">
            {!detail ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <EmptyState
                  title="Select a conversation"
                  description="Pick a prospect thread or start a new simulated chat."
                />
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {detail.lead_name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {detail.subject} · Simulated demo channel
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {detail.status === "handed_off" ? (
                      <Link
                        href="/handoffs"
                        className="text-[11px] font-medium text-accent hover:underline"
                      >
                        View Briefing →
                      </Link>
                    ) : null}
                    <Badge status={detail.status}>{humanize(detail.status)}</Badge>
                  </div>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/60 p-4 scrollbar-thin">
                  {detail.messages.map((m) => {
                    const isProspect = m.sender_type === "prospect";
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isProspect ? "items-start" : "items-end"}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                            isProspect
                              ? "border border-slate-200 bg-white text-slate-900"
                              : m.sender_type === "human_exec"
                                ? "bg-slate-800 text-white"
                                : "bg-accent text-white"
                          }`}
                        >
                          <SafeRichText text={m.content} />
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 px-1 text-[10px] text-slate-400">
                          <span>{m.sender_name || humanize(m.sender_type)}</span>
                          <span>· {formatDateTime(m.created_at)}</span>
                          {m.ai_provider ? (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                m.ai_provider === "deterministic_fallback"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-200/80 text-slate-700"
                              }`}
                            >
                              {m.ai_provider === "deterministic_fallback"
                                ? "Fallback rules (non-LLM)"
                                : m.ai_provider}
                            </span>
                          ) : null}
                          {m.memory_used ? (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                              Hindsight recall
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {warnings.length > 0 ? (
                  <div className="space-y-1 border-t border-amber-200 bg-amber-50 px-4 py-2 text-[11px] text-amber-900">
                    {warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span className="break-words">{w}</span>
                      </div>
                    ))}
                    {warnings.some((w) => w.includes("HTTP 429") || w.includes("LLM provider failure")) ? (
                      <div className="pl-5 text-[10px] font-medium text-amber-800">
                        Your message was saved safely. If Groq is temporarily rate-limited (free tier: 1,000 OTPM), wait ~20–25 seconds and retry.
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <form onSubmit={handleSend} className="border-t border-slate-200 bg-white p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="inline-flex rounded-md border border-slate-200 p-0.5">
                      <button
                        type="button"
                        onClick={() => setSenderType("prospect")}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          senderType === "prospect" ? "bg-slate-900 text-white" : "text-slate-600"
                        }`}
                      >
                        Simulate Prospect
                      </button>
                      <button
                        type="button"
                        onClick={() => setSenderType("human_exec")}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          senderType === "human_exec" ? "bg-slate-900 text-white" : "text-slate-600"
                        }`}
                      >
                        Send as Sales Exec
                      </button>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600">
                      <input
                        type="checkbox"
                        checked={memoryEnabled}
                        onChange={(e) => setMemoryEnabled(e.target.checked)}
                        className="rounded border-slate-300 text-accent"
                      />
                      <BrainCircuit className="h-3.5 w-3.5 text-accent" />
                      Memory {memoryEnabled ? "ON" : "OFF"}
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                      placeholder={
                        senderType === "prospect"
                          ? "Try: 'Actually switch to Kokapet, budget 85 lakh, show options and schedule a visit'"
                          : "Send a manual executive note..."
                      }
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-accent focus:outline-none"
                    />
                    <Button type="submit" disabled={sending || !messageText.trim()}>
                      <Send className="h-4 w-4" />
                      {sending ? "..." : "Send"}
                    </Button>
                  </div>
                </form>
              </>
            )}
          </Card>

          {/* Right prospect profile sidebar */}
          <Card className="p-4 lg:col-span-3">
            {lead ? (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{lead.full_name}</h3>
                    <Badge status={lead.status}>{humanize(lead.status)}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {lead.phone || lead.email || "No contact info"}
                  </p>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-600">Qualification</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {lead.qualification_score}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-accent transition-all"
                      style={{ width: `${lead.qualification_score}%` }}
                    />
                  </div>
                </div>

                <dl className="space-y-2 border-t border-slate-100 pt-3 text-xs">
                  {[
                    ["Property", `${lead.bedrooms ? `${lead.bedrooms} BHK ` : ""}${lead.property_type || "TBD"}`],
                    ["Location", lead.preferred_location || "Not specified"],
                    ["Budget", formatINR(lead.budget_max_inr)],
                    ["Timeline", lead.purchase_timeline || "Not specified"],
                    ["Channel pref", humanize(lead.preferred_channel)],
                    ["Site visit", lead.site_visit_interest || "None yet"],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-start justify-between gap-2">
                      <dt className="shrink-0 whitespace-nowrap text-slate-500">{k}</dt>
                      <dd className="text-right font-medium text-slate-800">{v}</dd>
                    </div>
                  ))}
                </dl>

                <div className="flex flex-col gap-2 border-t border-slate-100 pt-3">
                  <Link href={`/leads/${lead.id}`}>
                    <Button variant="secondary" size="sm" className="w-full">
                      View Requirement History
                    </Button>
                  </Link>
                  <Link href={`/memory?leadId=${lead.id}`}>
                    <Button variant="secondary" size="sm" className="w-full">
                      <BrainCircuit className="h-3.5 w-3.5" />
                      Inspect Hindsight Bank
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Select a thread to inspect prospect context.</p>
            )}
          </Card>
        </div>
      )}

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Start Simulated Conversation">
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">Prospect</span>
            <select
              value={newLeadId}
              onChange={(e) => setNewLeadId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name} ({l.preferred_location || "Area TBD"})
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button onClick={createConversation}>Start Thread</Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}

export default function ConversationsPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading conversations..." />}>
      <ConversationsWorkspace />
    </Suspense>
  );
}
