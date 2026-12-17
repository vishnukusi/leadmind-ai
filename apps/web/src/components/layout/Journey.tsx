"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/auth-provider";
import { apiFetch } from "@/lib/api";
import type { Lead } from "@/lib/types";
import { cx } from "@/lib/utils/format";

/**
 * Demo-workspace walkthrough strip linking to the real PostgreSQL UUID of Arjun Rao
 * (only rendered when organization.is_demo is true).
 */
export function Journey({ path }: { path: string }) {
  const { user, organization } = useAuth();
  const [arjunId, setArjunId] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!user || !organization?.is_demo) return;
    let cancelled = false;
    apiFetch<{ items: Lead[] }>("/api/v1/leads?search=Arjun&page_size=5")
      .then((res) => {
        if (cancelled) return;
        const match = res.items.find((l) =>
          l.full_name.toLowerCase().includes("arjun")
        );
        if (match) setArjunId(match.id);
      })
      .catch(() => {
        // Optional walkthrough shortcut; silently omit if unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [user, organization?.is_demo]);

  const steps = [
    { href: "/", label: "Overview", match: (p: string) => p === "/" },
    {
      href: arjunId ? `/leads/${arjunId}` : "/leads",
      label: "Profile",
      match: (p: string) => (arjunId ? p.startsWith(`/leads/${arjunId}`) : p.startsWith("/leads")),
    },
    { href: "/conversations", label: "Conversation", match: (p: string) => p === "/conversations" },
    {
      href: arjunId ? `/memory?leadId=${arjunId}` : "/memory",
      label: "Memory",
      match: (p: string) => p === "/memory",
    },
    {
      href: arjunId ? `/properties?leadId=${arjunId}` : "/properties",
      label: "Property match",
      match: (p: string) => p === "/properties",
    },
    { href: "/follow-ups", label: "Follow-up", match: (p: string) => p === "/follow-ups" },
    { href: "/handoffs", label: "Handoff", match: (p: string) => p === "/handoffs" },
  ];

  useEffect(() => {
    const ol = listRef.current;
    const step = ol?.querySelector<HTMLElement>("[aria-current]");
    if (ol && step) {
      ol.scrollLeft +=
        step.getBoundingClientRect().left - ol.getBoundingClientRect().left - 16;
    }
  }, [path]);

  if (!organization?.is_demo || !steps.some((s) => s.match(path))) return null;

  return (
    <nav aria-label="Demo walkthrough" className="border-b border-line bg-surface">
      <ol
        ref={listRef}
        className="mx-auto flex max-w-content items-center gap-1 overflow-x-auto px-4 py-1.5 text-label sm:px-6"
      >
        <li className="mr-2 whitespace-nowrap text-muted">
          Follow Arjun&apos;s story
        </li>
        {steps.map((s, i) => {
          const current = s.match(path);
          return (
            <li key={s.label}>
              <Link
                href={s.href}
                aria-current={current ? "step" : undefined}
                className={cx(
                  "inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded px-2 font-medium",
                  current
                    ? "bg-memory-soft text-memory-ink"
                    : "text-muted hover:text-ink"
                )}
              >
                <span className="tabular-nums">{i + 1}.</span>
                {s.label}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
