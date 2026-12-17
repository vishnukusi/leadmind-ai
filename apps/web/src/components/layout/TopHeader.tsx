"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Menu } from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { IconButton, SearchInput, StatusBadge } from "@/components/ui/core";
import { cx } from "@/lib/utils/format";
import { NAV, isActive } from "./nav";

function dotClass(status?: string) {
  if (status === "connected" || status === "configured" || status === "ok") {
    return "bg-success";
  }
  if (status === "disabled") return "bg-slate-400";
  if (status === "unconfigured" || status === "degraded") return "bg-warning";
  return "bg-danger";
}

export function TopHeader({
  path,
  onMenu,
}: {
  path: string;
  onMenu: () => void;
}) {
  const [q, setQ] = useState("");
  const router = useRouter();
  const { organization, health } = useAuth();
  const current = NAV.find((n) => isActive(path, n.href))?.label ?? "LeadMind AI";

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface px-2 sm:px-6">
      <IconButton label="Open menu" className="lg:hidden" onClick={onMenu}>
        <Menu className="size-5" />
      </IconButton>
      <p className="truncate font-medium text-ink">{current}</p>

      <form
        className="ml-auto hidden w-60 md:block"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const query = q.trim();
          router.push(query ? `/leads?q=${encodeURIComponent(query)}` : "/leads");
        }}
      >
        <SearchInput label="Search leads" value={q} onChange={setQ} />
      </form>

      <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
        <Link
          href="/settings"
          className="hidden items-center gap-2.5 rounded-md border border-line bg-canvas px-2.5 py-1 text-label text-ink hover:bg-slate-100 xl:flex"
          title="View live integration health"
        >
          {(
            [
              ["DB", health?.database.status],
              ["Hindsight", health?.hindsight.status],
              ["LLM", health?.llm.status],
            ] as const
          ).map(([lbl, st]) => (
            <span key={lbl} className="inline-flex items-center gap-1">
              <span aria-hidden className={cx("size-2 rounded-full", dotClass(st))} />
              <span>{lbl}</span>
            </span>
          ))}
        </Link>
        {organization?.is_demo ? (
          <StatusBadge tone="warning">Demo data (fictional)</StatusBadge>
        ) : (
          <StatusBadge tone="accent">Live API</StatusBadge>
        )}
      </div>
    </header>
  );
}
