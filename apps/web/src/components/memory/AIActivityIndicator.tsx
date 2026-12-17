import {
  AlertTriangle,
  Brain,
  Building2,
  RefreshCw,
  Sparkles,
  UserRound,
} from "lucide-react";

import { StatusBadge } from "@/components/ui/core";
import type { EvidenceTag } from "@/lib/view-types";

const ICONS = {
  llm: Sparkles,
  fallback: AlertTriangle,
  memory: Brain,
  updated: RefreshCw,
  property: Building2,
  handoff: UserRound,
};

/** Render strictly what the backend message record confirms. */
export function AIActivityIndicator({ evidence }: { evidence: EvidenceTag[] }) {
  if (!evidence.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {evidence.map((e) => {
        const Icon = ICONS[e.icon];
        return (
          <StatusBadge key={e.key} tone={e.tone}>
            <Icon aria-hidden className="size-3" />
            {e.label}
          </StatusBadge>
        );
      })}
    </span>
  );
}
