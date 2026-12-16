import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(amount?: number | null): string {
  if (amount == null || Number.isNaN(amount)) return "Not set";
  if (amount >= 10_000_000) return `₹${(amount / 10_000_000).toFixed(2)} Cr`;
  if (amount >= 100_000) return `₹${(amount / 100_000).toFixed(1)} L`;
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRelative(value?: string | null): string {
  if (!value) return "Never";
  const d = new Date(value);
  const diffSec = Math.round((Date.now() - d.getTime()) / 1000);
  if (Math.abs(diffSec) < 60) return "Just now";
  const diffMin = Math.round(diffSec / 60);
  if (Math.abs(diffMin) < 60) return diffMin > 0 ? `${diffMin}m ago` : `in ${-diffMin}m`;
  const diffHr = Math.round(diffMin / 60);
  if (Math.abs(diffHr) < 24) return diffHr > 0 ? `${diffHr}h ago` : `in ${-diffHr}h`;
  const diffDay = Math.round(diffHr / 24);
  return diffDay > 0 ? `${diffDay}d ago` : `in ${-diffDay}d`;
}

export function humanize(value?: string | null): string {
  if (!value) return "—";
  if (value.toLowerCase() === "whatsapp") return "WhatsApp";
  if (value.toLowerCase() === "llm") return "LLM";
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export const LEAD_STATUS_OPTIONS = [
  "new",
  "contacted",
  "qualified",
  "visit_scheduled",
  "negotiation",
  "converted",
  "lost",
  "nurture",
] as const;

export function statusBadgeClass(status: string): string {
  switch (status) {
    case "connected":
    case "qualified":
    case "converted":
    case "exact":
    case "approved":
    case "completed":
    case "available":
    case "success":
    case "resolved":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "visit_scheduled":
    case "contacted":
    case "scheduled":
    case "assigned":
    case "in_progress":
    case "configured":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "negotiation":
    case "pending_approval":
    case "approximate":
    case "limited":
    case "unconfigured":
    case "medium":
    case "high":
    case "nurture":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "lost":
    case "failed":
    case "unavailable":
    case "unreachable":
    case "urgent":
    case "cancelled":
    case "sold_out":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}
