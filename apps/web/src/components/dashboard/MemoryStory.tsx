import Link from "next/link";

import { RequirementThread } from "@/components/memory/RequirementThread";
import { Card, buttonClass } from "@/components/ui/core";
import type { Lead } from "@/lib/types";
import type { RequirementChangeView } from "@/lib/view-types";

const STEPS = [
  ["Capture", "Requirements from every enquiry", "/leads"],
  ["Retain", "Context is stored in Hindsight", "/memory"],
  ["Recall", "Relevant memories return mid-chat", "/conversations"],
  ["Act", "Grounded follow-ups awaiting review", "/follow-ups"],
  ["Hand off", "Briefing with the complete story", "/handoffs"],
] as const;

export function MemoryStory({
  lead,
  history = [],
  isDemoWorkspace = false,
}: {
  lead?: Lead | null;
  history?: RequirementChangeView[];
  isDemoWorkspace?: boolean;
}) {
  const latestChange = history.find((h) => h.from && h.from !== h.to);

  return (
    <Card
      title="Every conversation makes LeadMind better informed about the buyer"
      action={
        lead ? (
          <Link href={`/leads/${lead.id}`} className={buttonClass("primary")}>
            Open {lead.full_name.split(" ")[0]}&apos;s profile
          </Link>
        ) : undefined
      }
    >
      {lead && latestChange ? (
        <div className="mb-5 space-y-2">
          <p className="max-w-[75ch] text-body text-muted">
            {isDemoWorkspace ? "Example: " : ""}
            {lead.full_name} updated {latestChange.fieldLabel.toLowerCase()} from{" "}
            <s className="text-muted">{latestChange.from}</s> to{" "}
            <strong className="font-semibold text-ink">{latestChange.to}</strong>.
            LeadMind kept the earlier requirement in immutable history.
          </p>
          <RequirementThread lead={lead} history={history} />
        </div>
      ) : null}

      <ol className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {STEPS.map(([name, text, href], i) => (
          <li key={name} className="border-t-2 border-memory pt-2">
            <Link href={href} className="block hover:underline">
              <span className="font-semibold text-ink">
                {i + 1}. {name}
              </span>
              <span className="block text-table text-muted">{text}</span>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}
