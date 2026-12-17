export interface User {
  id: string;
  organization_id: string;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  domain: string;
  city: string;
  country: string;
  description: string | null;
  is_demo: boolean;
  settings_json: Record<string, unknown>;
}

export interface SalesExec {
  id: string;
  display_name: string;
  phone: string | null;
  territory: string;
  max_active_leads: number;
  is_available: boolean;
  active_lead_count: number;
}

export interface LeadSource {
  id: string;
  name: string;
  slug: string;
  channel_type: string;
}

export interface RequirementHistoryItem {
  id: string;
  field_name: string;
  old_value: unknown;
  new_value: unknown;
  reason: string | null;
  changed_by: string;
  created_at: string;
}

export interface Lead {
  id: string;
  organization_id: string;
  source_id: string | null;
  assigned_exec_id: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  status: string;
  priority: string;
  property_type: string | null;
  bedrooms: number | null;
  preferred_location: string | null;
  secondary_locations_json: string[];
  budget_min_inr: number | null;
  budget_max_inr: number | null;
  purchase_timeline: string | null;
  amenities_json: string[];
  connectivity_preferences: string | null;
  preferred_channel: string;
  site_visit_interest: string | null;
  notes: string | null;
  qualification_score: number;
  memory_bank_id: string;
  opted_out: boolean;
  opted_out_at: string | null;
  last_contacted_at: string | null;
  archived_at: string | null;
  is_demo_data: boolean;
  created_at: string;
  updated_at: string;
  source_name: string | null;
  assigned_exec_name: string | null;
}

export interface LeadDetail extends Lead {
  requirement_history: RequirementHistoryItem[];
  consent_records: Array<{
    id: string;
    channel: string;
    consent_type: string;
    granted: boolean;
    source: string;
    notes: string | null;
    recorded_at: string;
  }>;
}

export interface Conversation {
  id: string;
  lead_id: string;
  channel: string;
  status: string;
  subject: string | null;
  last_message_at: string | null;
  created_at: string;
  lead_name: string | null;
  lead_status: string | null;
  qualification_score: number;
  message_count: number;
  last_message_preview: string | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  lead_id: string;
  direction: string;
  sender_type: string;
  sender_name: string | null;
  content: string;
  channel: string;
  delivery_status: string;
  ai_provider: string | null;
  ai_model: string | null;
  memory_used: boolean;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface ConversationDetail extends Conversation {
  messages: Message[];
}

export interface PropertyItem {
  id: string;
  code: string;
  name: string;
  developer: string;
  location: string;
  micro_market: string | null;
  property_type: string;
  bedrooms: number;
  configuration: string;
  price_min_inr: number;
  price_max_inr: number;
  carpet_area_sqft: number | null;
  amenities_json: string[];
  connectivity_info: string | null;
  payment_plan_summary: string | null;
  possession_date: string | null;
  availability_status: string;
  description: string | null;
  source_label: string;
  is_demo_data: boolean;
  last_verified_at: string;
}

export interface PropertyMatch {
  property: PropertyItem;
  match_type: "exact" | "approximate";
  match_score: number;
  within_budget: boolean;
  budget_delta_inr: number | null;
  reasons: string[];
  concerns: string[];
}

export interface FollowupTask {
  id: string;
  lead_id: string;
  lead_name: string | null;
  assigned_exec_id: string | null;
  assigned_exec_name: string | null;
  task_type: string;
  title: string;
  reason: string;
  suggested_message: string | null;
  channel: string;
  priority: string;
  status: string;
  requires_approval: boolean;
  scheduled_for: string;
  retry_count: number;
  max_retries: number;
  last_error: string | null;
  approved_at: string | null;
  completed_at: string | null;
  decision_context_json: Record<string, unknown>;
  created_at: string;
}

export interface Appointment {
  id: string;
  lead_id: string;
  property_id: string | null;
  assigned_exec_id: string | null;
  title: string;
  scheduled_for: string;
  status: string;
  channel: string;
  notes: string | null;
  created_at: string;
}

export interface Handoff {
  id: string;
  lead_id: string;
  lead_name: string | null;
  assigned_exec_id: string | null;
  assigned_exec_name: string | null;
  trigger_type: string;
  trigger_reason: string;
  priority: string;
  status: string;
  briefing_json: Record<string, unknown>;
  executive_notes: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface SystemHealth {
  status: string;
  app_name: string;
  version: string;
  environment: string;
  database: { status: string; detail?: string | null };
  hindsight: { status: string; detail?: string | null; endpoint?: string | null; version?: string | null };
  llm: { status: string; detail?: string | null; version?: string | null };
  messaging: { simulated_enabled: boolean; whatsapp_configured: boolean };
  timestamp: string;
}

export interface DashboardAnalytics {
  generated_at: string;
  window_days: number | null;
  contains_demo_data: boolean;
  kpis: {
    total_leads: number;
    new_leads: number;
    qualified_leads: number;
    followups_due_today: number;
    overdue_followups: number;
    pending_approvals: number;
    site_visits_scheduled: number;
    open_handoffs: number;
    total_agent_runs: number;
    memory_ops_success: number;
    memory_ops_failed: number;
  };
  pipeline: Array<{ status: string; count: number }>;
  sources: Array<{ source: string; count: number }>;
  workload: Array<{
    executive: string;
    territory: string;
    active_leads: number;
    capacity: number;
    open_handoffs: number;
  }>;
  handoff_triggers: Array<{ trigger: string; count: number }>;
  agent_activity: Array<{ action: string; count: number }>;
  memory_operations: Array<{ operation: string; status: string; count: number }>;
}

export interface MemoryOperationLog {
  id: string;
  lead_id: string | null;
  bank_id: string;
  operation: string;
  status: string;
  query_text: string | null;
  result_count: number;
  duration_ms: number | null;
  error_message: string | null;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface ActivityItem {
  id: string;
  lead_id: string | null;
  action_type: string;
  summary: string;
  provider: string | null;
  model?: string | null;
  memory_used: boolean;
  status: string;
  error_detail?: string | null;
  latency_ms?: number | null;
  created_at: string;
}

export interface MemoryFact {
  id: string | null;
  text: string;
  type: string;
  timestamp: string | null;
}

export interface MemoryAnnotation {
  id: string;
  action: string;
  content: string;
  synced_to_hindsight: boolean;
  sync_error: string | null;
  created_at: string;
}

export interface TimelineData {
  lead_id: string;
  prospect_name: string;
  bank_id: string;
  hindsight_status: string;
  hindsight_error: string | null;
  memories: MemoryFact[];
  requirement_changes: RequirementHistoryItem[];
  annotations: MemoryAnnotation[];
  operations: MemoryOperationLog[];
}

export interface CompareResult {
  prospect_name: string;
  message: string;
  hindsight_status: string;
  comparison_notes: string[];
  memory_enabled: {
    reply: string;
    known_context: Record<string, unknown>;
    hindsight_recalled: Array<{ text: string }>;
    hindsight_status?: string;
    ai_mode?: string;
  };
  memory_disabled: {
    reply: string;
    known_context: Record<string, unknown>;
    ai_mode?: string;
  };
}

export interface SettingsSummary {
  organization: {
    name: string;
    slug: string;
    city: string;
    country: string;
    is_demo: boolean;
  };
  policy: {
    followup_min_hours_between_contacts: number;
    followup_max_per_week: number;
    auto_handoff_on_visit: boolean;
    require_approval_for_outbound: boolean;
  };
  integrations: {
    hindsight: {
      enabled: boolean;
      status: string;
      endpoint: string | null;
      version?: string | null;
      error_message: string | null;
    };
    llm: {
      provider: string;
      model: string;
      configured: boolean;
      deterministic_fallback_enabled: boolean;
    };
    messaging: {
      simulated_enabled: boolean;
      whatsapp_enabled: boolean;
      whatsapp_configured: boolean;
    };
  };
}

export interface WhatsAppConfigSummary {
  configured: boolean;
  config: {
    phone_number_id: string;
    display_label: string | null;
    access_token_env_key: string | null;
    is_active: boolean;
  } | null;
}

export interface HandoffBriefing {
  current_requirements?: Record<string, unknown>;
  requirement_changes?: Array<{ field: string; from: unknown; to: unknown; at?: string; reason?: string }>;
  conversation_summary?: string[];
  promises_pending?: string[];
  objections?: string[];
  relevant_memory?: Array<{ text?: string; timestamp?: string | null; type?: string }>;
  site_visit_status?: string;
  recommended_next_action?: string;
  escalation_reason?: string;
}
