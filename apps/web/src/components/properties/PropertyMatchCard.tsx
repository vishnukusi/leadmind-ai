import { Check, X } from "lucide-react";

import { Card, StatusBadge } from "@/components/ui/core";
import { evaluateMatchChecks } from "@/lib/mappers";
import type { PropertyMatch } from "@/lib/types";
import { humanize } from "@/lib/utils";
import { budgetGapInr, cx, day, lakhFromInr } from "@/lib/utils/format";

export function PropertyMatchCard({
  match,
  lead,
}: {
  match: PropertyMatch;
  lead?: { preferred_location?: string | null; bedrooms?: number | null } | null;
}) {
  const { property: p } = match;
  const { budgetOk, locationOk, bedroomsOk } = evaluateMatchChecks(match, lead);
  const checks = [
    ["Budget", budgetOk],
    ["Location", locationOk],
    ["Bedrooms", bedroomsOk],
  ] as const;

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold text-ink">{p.name}</h3>
          <p className="text-table text-muted">
            {p.location} · {p.configuration}
          </p>
        </div>
        <StatusBadge tone={match.match_type === "exact" ? "success" : "warning"}>
          {humanize(match.match_type)} · {Math.round(match.match_score)}
        </StatusBadge>
      </div>

      <p className="mt-2 font-semibold text-ink tabular-nums">
        {lakhFromInr(p.price_min_inr)} to {lakhFromInr(p.price_max_inr)}
      </p>

      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-table">
        {checks.map(([label, ok]) => (
          <li
            key={label}
            className={cx(
              "inline-flex items-center gap-1",
              ok ? "text-success" : "text-warning-ink"
            )}
          >
            {ok ? (
              <Check className="size-3.5" aria-hidden />
            ) : (
              <X className="size-3.5" aria-hidden />
            )}
            {label}
            {ok ? " fits" : " differs"}
          </li>
        ))}
      </ul>

      <p className="mt-2 text-table text-muted">
        {budgetGapInr(match.budget_delta_inr, match.within_budget)}.{" "}
        {match.reasons[0] || ""}
      </p>
      {match.concerns[0] ? (
        <p className="mt-1 text-label text-warning-ink">{match.concerns[0]}</p>
      ) : null}

      <p className="mt-2 border-t border-line pt-2 text-label text-muted">
        {humanize(p.availability_status)} · {p.possession_date || "Possession TBD"} ·{" "}
        {p.is_demo_data ? "Demo · " : ""}Verified {day(p.last_verified_at)}
      </p>
    </Card>
  );
}
