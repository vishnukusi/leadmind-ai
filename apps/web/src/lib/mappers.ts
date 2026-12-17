import type {
  MemoryFact,
  Message,
  PropertyMatch,
  RequirementHistoryItem,
  SystemHealth,
} from "@/lib/types";
import { humanize } from "@/lib/utils";
import { lakhFromInr } from "@/lib/utils/format";
import type {
  EvidenceTag,
  IntegrationItemView,
  MemoryFactView,
  RequirementChangeView,
  RequirementField,
  Tone,
} from "@/lib/view-types";

export function leadStatusTone(status: string): Tone {
  switch (status) {
    case "new":
      return "accent";
    case "qualified":
    case "converted":
      return "success";
    case "visit_scheduled":
    case "negotiation":
    case "nurture":
      return "warning";
    case "lost":
      return "neutral";
    case "contacted":
    default:
      return "neutral";
  }
}

export function leadStatusLabel(status: string): string {
  switch (status) {
    case "visit_scheduled":
      return "Site Visit";
    case "converted":
      return "Won";
    default:
      return humanize(status);
  }
}

export function priorityTone(priority: string): Tone {
  if (priority === "urgent" || priority === "high") return "danger";
  if (priority === "medium") return "warning";
  return "neutral";
}

export function followupStatusTone(status: string): Tone {
  switch (status) {
    case "pending_approval":
      return "warning";
    case "scheduled":
    case "processing":
      return "accent";
    case "completed":
      return "success";
    case "failed":
      return "danger";
    case "cancelled":
    default:
      return "neutral";
  }
}

export function followupStatusLabel(status: string): string {
  switch (status) {
    case "pending_approval":
      return "Awaiting approval";
    case "processing":
      return "Sending";
    default:
      return humanize(status);
  }
}

export function handoffStatusTone(status: string): Tone {
  switch (status) {
    case "resolved":
      return "success";
    case "in_progress":
      return "accent";
    case "assigned":
    case "open":
    default:
      return "warning";
  }
}

export function handoffQueueGroup(status: string): "pending" | "accepted" | "completed" {
  if (status === "resolved") return "completed";
  if (status === "in_progress") return "accepted";
  return "pending";
}

export function genericStatusTone(status: string): Tone {
  switch (status) {
    case "connected":
    case "configured":
    case "ok":
    case "success":
    case "available":
    case "exact":
    case "confirmed":
      return "success";
    case "limited":
    case "approximate":
    case "unconfigured":
    case "degraded":
    case "upcoming":
    case "handed_off":
      return "warning";
    case "unreachable":
    case "unavailable":
    case "failed":
    case "sold_out":
    case "error":
      return "danger";
    case "disabled":
    default:
      return "neutral";
  }
}

export function formatHistoryValue(fieldName: string, value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (fieldName.includes("budget")) {
    const num = Number(value);
    if (!Number.isNaN(num)) return lakhFromInr(num);
  }
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.join(", ") || null;
  return JSON.stringify(value);
}

export function mapRequirementField(fieldName: string): RequirementField | null {
  if (fieldName === "preferred_location") return "location";
  if (fieldName === "bedrooms") return "bedrooms";
  if (fieldName === "budget_max_inr" || fieldName === "budget_min_inr") return "budget";
  if (fieldName === "property_type") return "propertyType";
  if (fieldName === "purchase_timeline") return "timeline";
  return null;
}

function prettyRequirementFieldLabel(fieldName: string): string {
  switch (fieldName) {
    case "preferred_location":
      return "Location";
    case "budget_max_inr":
      return "Max budget";
    case "budget_min_inr":
      return "Min budget";
    case "property_type":
      return "Property type";
    case "purchase_timeline":
      return "Buying timeline";
    case "site_visit_interest":
      return "Site visit";
    case "preferred_channel":
      return "Preferred channel";
    default:
      return humanize(fieldName);
  }
}

export function mapRequirementHistory(items: RequirementHistoryItem[]): RequirementChangeView[] {
  return items.map((item) => ({
    id: item.id,
    field: mapRequirementField(item.field_name),
    fieldLabel: prettyRequirementFieldLabel(item.field_name),
    from: formatHistoryValue(item.field_name, item.old_value),
    to: formatHistoryValue(item.field_name, item.new_value) ?? "Cleared",
    at: item.created_at,
    reason: item.reason,
    changedBy: item.changed_by,
  }));
}

export function mapMessageEvidence(msg: Message): EvidenceTag[] {
  const tags: EvidenceTag[] = [];
  if (msg.memory_used) {
    tags.push({
      key: "memory",
      label: "Hindsight recall",
      tone: "memory",
      icon: "memory",
    });
  }
  if (msg.ai_provider === "deterministic_fallback") {
    tags.push({
      key: "fallback",
      label: "Fallback rules (non-LLM)",
      tone: "warning",
      icon: "fallback",
    });
  } else if (msg.ai_provider) {
    tags.push({
      key: "llm",
      label: msg.ai_model ? `${msg.ai_provider} · ${msg.ai_model}` : msg.ai_provider,
      tone: "neutral",
      icon: "llm",
    });
  }
  const meta = msg.metadata_json || {};
  if (
    Array.isArray(meta.updated_fields) &&
    meta.updated_fields.length > 0
  ) {
    tags.push({
      key: "updated",
      label: "Requirement updated",
      tone: "memory",
      icon: "updated",
    });
  }
  if (
    Array.isArray(meta.matched_properties) &&
    meta.matched_properties.length > 0
  ) {
    tags.push({
      key: "property",
      label: "Property match used",
      tone: "neutral",
      icon: "property",
    });
  }
  if (meta.handoff_triggered === true || meta.escalated === true) {
    tags.push({
      key: "handoff",
      label: "Handoff triggered",
      tone: "warning",
      icon: "handoff",
    });
  }
  return tags;
}

function statusOk(status?: string | null): boolean | null {
  if (!status) return null;
  if (status === "connected" || status === "configured" || status === "ok") return true;
  if (status === "disabled" || status === "unconfigured") return null;
  return false;
}

export function mapHealthToIntegrations(health: SystemHealth | null): IntegrationItemView[] {
  if (!health) {
    return [
      { name: "Database", statusLabel: "checking", ok: null, detail: "Verifying PostgreSQL connection" },
      { name: "Hindsight", statusLabel: "checking", ok: null, detail: "Verifying Hindsight memory bank" },
      { name: "LLM", statusLabel: "checking", ok: null, detail: "Verifying LLM provider" },
    ];
  }
  return [
    {
      name: "PostgreSQL",
      statusLabel: health.database.status,
      ok: statusOk(health.database.status),
      detail: health.database.detail || "Authoritative transactional store",
    },
    {
      name: "Hindsight",
      statusLabel: health.hindsight.version
        ? `${health.hindsight.status} v${health.hindsight.version}`
        : health.hindsight.status,
      ok: statusOk(health.hindsight.status),
      detail: health.hindsight.detail || health.hindsight.endpoint || "Persistent memory engine",
    },
    {
      name: "LLM",
      statusLabel: health.llm.status,
      ok: statusOk(health.llm.status),
      detail: health.llm.detail || "Configured extraction provider",
    },
  ];
}

export function inferMemoryCategory(text: string, fallbackType?: string | null): string {
  const lower = text.toLowerCase();
  if (lower.includes("budget") || lower.includes("lakh") || lower.includes("crore") || lower.includes("₹")) {
    return "Budget";
  }
  if (
    lower.includes("location") ||
    lower.includes("area") ||
    lower.includes("kokapet") ||
    lower.includes("gachibowli") ||
    lower.includes("kondapur") ||
    lower.includes("financial district")
  ) {
    return "Location";
  }
  if (lower.includes("visit") || lower.includes("saturday") || lower.includes("sunday") || lower.includes("tour")) {
    return "Site visit";
  }
  if (lower.includes("whatsapp") || lower.includes("call") || lower.includes("email") || lower.includes("prefer")) {
    return "Communication";
  }
  if (lower.includes("promise") || lower.includes("brochure") || lower.includes("payment plan") || lower.includes("send")) {
    return "Promises";
  }
  if (lower.includes("timeline") || lower.includes("days") || lower.includes("month") || lower.includes("possession")) {
    return "Timeline";
  }
  if (lower.includes("concern") || lower.includes("objection") || lower.includes("expensive") || lower.includes("metro")) {
    return "Objections";
  }
  if (fallbackType && fallbackType !== "world") return humanize(fallbackType);
  return "Context";
}

export function mapMemoryFacts(facts: MemoryFact[]): MemoryFactView[] {
  return facts.map((f, idx) => ({
    id: f.id || `fact-${idx}`,
    text: f.text,
    category: inferMemoryCategory(f.text, f.type),
    timestamp: f.timestamp,
  }));
}

export function evaluateMatchChecks(
  match: PropertyMatch,
  lead?: { preferred_location?: string | null; bedrooms?: number | null } | null
): { budgetOk: boolean; locationOk: boolean; bedroomsOk: boolean } {
  const locationOk = lead?.preferred_location
    ? match.property.location.toLowerCase().includes(lead.preferred_location.toLowerCase()) ||
      match.reasons.some((r) => r.toLowerCase().includes("location"))
    : match.match_type === "exact";
  const bedroomsOk = lead?.bedrooms != null
    ? match.property.bedrooms === lead.bedrooms
    : match.reasons.some((r) => r.toLowerCase().includes("bhk") || r.toLowerCase().includes("bedroom"));
  return {
    budgetOk: match.within_budget,
    locationOk,
    bedroomsOk,
  };
}
