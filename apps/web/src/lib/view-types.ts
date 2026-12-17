export type Tone = "neutral" | "accent" | "memory" | "success" | "warning" | "danger";

export type RequirementField =
  | "location"
  | "bedrooms"
  | "budget"
  | "propertyType"
  | "timeline";

export interface RequirementChangeView {
  id: string;
  field: RequirementField | null;
  fieldLabel: string;
  from: string | null;
  to: string;
  at: string;
  reason: string | null;
  changedBy: string;
}

export interface EvidenceTag {
  key: string;
  label: string;
  tone: Tone;
  icon: "llm" | "fallback" | "memory" | "updated" | "property" | "handoff";
}

export interface IntegrationItemView {
  name: string;
  statusLabel: string;
  ok: boolean | null;
  detail: string;
}

export interface MemoryFactView {
  id: string;
  text: string;
  category: string;
  timestamp: string | null;
  superseded?: boolean;
}
