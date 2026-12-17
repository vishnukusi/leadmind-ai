"use client";

import Link from "next/link";
import { Brain, LogOut } from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { IconButton, UserAvatar } from "@/components/ui/core";
import { humanize } from "@/lib/utils";
import { cx } from "@/lib/utils/format";
import { NAV, isActive } from "./nav";

export function Sidebar({
  path,
  onNavigate,
}: {
  path: string;
  onNavigate: () => void;
}) {
  const { user, organization, logout } = useAuth();

  return (
    <div className="flex h-full flex-col">
      <Link
        href="/"
        onClick={onNavigate}
        className="flex items-center gap-2.5 px-4 py-4"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-memory text-white">
          <Brain aria-hidden className="size-4" />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block font-semibold text-ink">LeadMind AI</span>
          <span className="block truncate text-label text-muted">
            {organization?.name || "Sales workspace"}
          </span>
        </span>
      </Link>

      <nav
        aria-label="Main"
        className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 scrollbar-thin"
      >
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex min-h-10 items-center gap-3 rounded-md px-3 text-body font-medium",
                active
                  ? "bg-accent-soft text-accent-hover"
                  : "text-muted hover:bg-canvas hover:text-ink"
              )}
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      {organization?.is_demo ? (
        <div className="mx-3 mb-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-label text-warning-ink">
          Demo workspace · fictional UrbanNest data
        </div>
      ) : null}

      <div className="flex items-center gap-2.5 border-t border-line p-3">
        <UserAvatar name={user?.full_name || "?"} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-table font-medium text-ink">
            {user?.full_name || "Signed-in user"}
          </span>
          <span className="block truncate text-label text-muted">
            {user?.role ? humanize(user.role) : ""}
          </span>
        </span>
        <IconButton
          label="Sign out"
          onClick={() => {
            onNavigate();
            void logout();
          }}
        >
          <LogOut className="size-4" />
        </IconButton>
      </div>
    </div>
  );
}
