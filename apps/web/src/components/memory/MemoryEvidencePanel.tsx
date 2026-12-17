import { StatusBadge } from "@/components/ui/core";
import { day } from "@/lib/utils/format";
import type { MemoryFactView } from "@/lib/view-types";

export function MemoryEvidencePanel({
  memories,
  empty = "No Hindsight memories stored for this prospect yet.",
}: {
  memories: MemoryFactView[];
  empty?: string;
}) {
  if (!memories.length) {
    return <p className="text-table text-muted">{empty}</p>;
  }
  return (
    <ul className="divide-y divide-line">
      {memories.map((m) => (
        <li
          key={m.id}
          className="border-l-2 border-l-memory py-2.5 pl-3 first:pt-0 last:pb-0"
        >
          <p className={m.superseded ? "text-table text-muted" : "text-table text-ink"}>
            {m.text}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-label text-muted">
            <span>
              {m.category}
              {m.timestamp ? `, ${day(m.timestamp)}` : ""}
            </span>
            {m.superseded ? <StatusBadge>Earlier version, kept</StatusBadge> : null}
          </p>
        </li>
      ))}
    </ul>
  );
}
