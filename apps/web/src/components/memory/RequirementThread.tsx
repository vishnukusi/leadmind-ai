import { ArrowRight } from "lucide-react";

import type { Lead } from "@/lib/types";
import { humanize } from "@/lib/utils";
import { cx, day, lakhFromInr } from "@/lib/utils/format";
import type { RequirementChangeView, RequirementField } from "@/lib/view-types";

const LABELS: Record<RequirementField, string> = {
  location: "Location",
  bedrooms: "Bedrooms",
  budget: "Budget",
  propertyType: "Property type",
  timeline: "Buying timeline",
};

export const fieldLabel = (f: RequirementField) => LABELS[f];

function currentRequirementValue(lead: Lead, field: RequirementField): string {
  switch (field) {
    case "location":
      return lead.preferred_location || "Not specified";
    case "bedrooms":
      return lead.bedrooms != null ? `${lead.bedrooms} BHK` : "Not set";
    case "budget":
      return lakhFromInr(lead.budget_max_inr);
    case "propertyType":
      return lead.property_type ? humanize(lead.property_type) : "Apartment";
    case "timeline":
      return lead.purchase_timeline || "Not specified";
  }
}

/** Signature element: current requirements with what they used to be beside them. */
export function RequirementThread({
  lead,
  history = [],
  fields = ["location", "bedrooms", "budget", "timeline"],
  compact = false,
}: {
  lead: Lead;
  history?: RequirementChangeView[];
  fields?: RequirementField[];
  compact?: boolean;
}) {
  return (
    <dl
      className={cx(
        "grid gap-px overflow-hidden rounded-md border border-line bg-line",
        compact
          ? "grid-cols-2"
          : fields.length === 5
            ? "grid-cols-2 lg:grid-cols-5"
            : "grid-cols-2 lg:grid-cols-4"
      )}
    >
      {fields.map((f) => {
        const latestChange = [...history]
          .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
          .find((h) => h.field === f && h.from && h.from !== h.to);
        return (
          <div
            key={f}
            className={cx(
              "min-w-0 px-3 py-2.5",
              fields.length % 2 === 1 &&
                f === fields[fields.length - 1] &&
                "col-span-2 lg:col-span-1",
              latestChange ? "bg-memory-soft" : "bg-surface"
            )}
          >
            <dt className="text-label text-muted">{LABELS[f]}</dt>
            <dd
              className={cx(
                "font-semibold text-ink break-words",
                compact ? "text-table" : "text-section"
              )}
            >
              {currentRequirementValue(lead, f)}
            </dd>
            {latestChange ? (
              <dd className="mt-0.5 text-label text-memory-ink">
                Was <s>{latestChange.from}</s>, changed {day(latestChange.at)}
              </dd>
            ) : null}
          </div>
        );
      })}
    </dl>
  );
}

export function ChangeLine({ from, to }: { from: string; to: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <s className="text-muted">{from}</s>
      <ArrowRight aria-label="changed to" className="size-3.5 text-memory" />
      <strong className="font-semibold text-ink">{to}</strong>
    </span>
  );
}
