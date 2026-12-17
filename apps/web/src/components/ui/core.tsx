"use client";

import React from "react";
import Link from "next/link";
import { AlertCircle, Search } from "lucide-react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

import { leadStatusLabel, leadStatusTone, priorityTone } from "@/lib/mappers";
import { cx, initials } from "@/lib/utils/format";
import type { Tone } from "@/lib/view-types";

const variants = {
  primary: "bg-accent text-white hover:bg-accent-hover border border-transparent",
  secondary: "border border-line bg-surface text-ink hover:bg-canvas",
  quiet: "border border-transparent text-muted hover:bg-canvas hover:text-ink",
  danger: "border border-line bg-surface text-danger hover:bg-red-50",
};

const sizes = {
  sm: "min-h-8 px-2.5 text-label",
  md: "min-h-10 px-3 text-table md:min-h-9",
};

export const buttonClass = (
  variant: keyof typeof variants = "secondary",
  size: keyof typeof sizes = "md"
) =>
  cx(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
    sizes[size],
    variants[variant]
  );

export function Button({
  variant = "secondary",
  size = "md",
  type = "button",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
}) {
  return (
    <button
      type={type}
      {...props}
      className={cx(buttonClass(variant, size), className)}
    />
  );
}

export function IconButton({
  label,
  children,
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      {...props}
      className={cx(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted hover:bg-canvas hover:text-ink",
        className
      )}
    >
      {children}
    </button>
  );
}

export function Card({
  title,
  action,
  children,
  className,
  flush,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section
      className={cx(
        "min-w-0 rounded-lg border border-line bg-surface",
        className
      )}
    >
      {title ? (
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2 sm:px-5">
          <h2 className="text-section font-semibold text-ink">{title}</h2>
          {action}
        </header>
      ) : null}
      <div className={flush ? "" : "p-4 sm:p-5"}>{children}</div>
    </section>
  );
}

/** Metrics share one bordered strip so they read as a summary, not competing boxes. */
export function MetricStrip({
  items,
}: {
  items: { label: string; value: number | string | null; sub?: string; href?: string }[];
}) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-5">
      {items.map((m, i) => {
        const body = (
          <>
            <dt className="text-label text-muted">{m.label}</dt>
            <dd
              className={cx(
                "tabular-nums",
                m.value === null
                  ? "pt-1 text-body text-muted"
                  : "text-metric font-semibold text-ink"
              )}
            >
              {m.value ?? "Not recorded"}
            </dd>
            {m.sub ? (
              <dd className="mt-0.5 truncate text-label text-muted">{m.sub}</dd>
            ) : null}
          </>
        );
        return (
          <div
            key={m.label}
            className={cx(
              "bg-surface",
              i === items.length - 1 &&
                items.length % 2 === 1 &&
                "col-span-2 sm:col-span-1"
            )}
          >
            {m.href ? (
              <Link href={m.href} className="block h-full px-4 py-3 hover:bg-canvas">
                {body}
              </Link>
            ) : (
              <div className="px-4 py-3">{body}</div>
            )}
          </div>
        );
      })}
    </dl>
  );
}

const tones: Record<Tone, string> = {
  neutral: "bg-slate-100 text-slate-700",
  accent: "bg-accent-soft text-accent-hover",
  memory: "bg-memory-soft text-memory-ink",
  success: "bg-green-50 text-success",
  warning: "bg-amber-50 text-warning-ink",
  danger: "bg-red-50 text-red-700",
};

export type { Tone };

export function StatusBadge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-label font-medium",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function LeadStatusBadge({ status }: { status: string }) {
  return (
    <StatusBadge tone={leadStatusTone(status)}>
      {leadStatusLabel(status)}
    </StatusBadge>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const label = priority.charAt(0).toUpperCase() + priority.slice(1);
  return (
    <StatusBadge tone={priorityTone(priority)}>
      {label} priority
    </StatusBadge>
  );
}

export function StatusIndicator({ ok, label }: { ok: boolean | null; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-table text-ink">
      <span
        aria-hidden
        className={cx(
          "size-2 shrink-0 rounded-full",
          ok === null
            ? "border border-muted"
            : ok
              ? "bg-success"
              : "bg-danger"
        )}
      />
      {label}
    </span>
  );
}

export function UserAvatar({ name, large }: { name: string; large?: boolean }) {
  return (
    <span
      aria-hidden
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-slate-100 font-semibold text-slate-600",
        large ? "size-12 text-body" : "size-8 text-label"
      )}
    >
      {initials(name)}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-page font-semibold text-ink">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-[70ch] text-body text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <p className="font-medium text-ink">{title}</p>
      {hint ? <p className="max-w-[50ch] text-table text-muted">{hint}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-lg border border-line bg-surface px-4 py-8 text-center"
    >
      <AlertCircle className="size-5 text-danger" aria-hidden />
      <p className="max-w-[60ch] text-body text-ink">{message}</p>
      {retry ? <Button onClick={retry}>Try again</Button> : null}
    </div>
  );
}

export function LoadingSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-200/70" />
      ))}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  label,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <label className={cx("relative block min-w-0", className)}>
      <span className="sr-only">{label}</span>
      <Search
        aria-hidden
        className="pointer-events-none absolute left-3 top-3 size-4 text-muted"
      />
      <input
        type="search"
        className="field pl-9"
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function FilterDropdown({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <label className="block min-w-0">
      <span className="sr-only">{label}</span>
      <select
        aria-label={label}
        className="field pr-8 text-table"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{label}: all</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t, i) => (
        <button
          key={t.id}
          id={`tab-${t.id}`}
          role="tab"
          type="button"
          aria-selected={t.id === value}
          tabIndex={t.id === value ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (!step) return;
            const next = tabs[(i + step + tabs.length) % tabs.length].id;
            onChange(next);
            document.getElementById(`tab-${next}`)?.focus();
          }}
          className={cx(
            "min-h-10 whitespace-nowrap border-b-2 px-3 text-table font-medium",
            t.id === value
              ? "border-accent text-ink"
              : "border-transparent text-muted hover:text-ink"
          )}
        >
          {t.label}
          {t.count !== undefined ? (
            <span className="ml-1.5 text-muted">{t.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function Timeline({
  items,
}: {
  items: { id: string; title: ReactNode; meta: string; memory?: boolean }[];
}) {
  return (
    <ol className="space-y-4">
      {items.map((it) => (
        <li key={it.id} className="relative pl-6">
          <span
            aria-hidden
            className={cx(
              "absolute left-0 top-1.5 size-2.5 rounded-full",
              it.memory ? "bg-memory" : "bg-slate-300"
            )}
          />
          <span
            aria-hidden
            className="absolute -bottom-4 left-[4.5px] top-5 w-px bg-line [li:last-child>&]:hidden"
          />
          <div className="text-body text-ink">{it.title}</div>
          <p className="text-label text-muted">{it.meta}</p>
        </li>
      ))}
    </ol>
  );
}

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
  hideMobile?: boolean;
}

/** Table from md up; the same columns become a stacked list on phones. */
export function DataTable<T extends { id: string }>({
  rows,
  columns,
  caption,
}: {
  rows: T[];
  columns: Column<T>[];
  caption: string;
}) {
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-table">
          <caption className="sr-only">{caption}</caption>
          <thead className="border-b border-line text-label text-muted">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.header}
                  scope="col"
                  className={cx("px-4 py-2.5 font-medium", c.className)}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-canvas">
                {columns.map((c) => (
                  <td
                    key={c.header}
                    className={cx("px-4 py-3 align-middle", c.className)}
                  >
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line md:hidden">
        {rows.map((r) => (
          <li key={r.id} className="space-y-2 p-4">
            {columns[0].cell(r)}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-table">
              {columns
                .slice(1)
                .filter((c) => !c.hideMobile)
                .map((c) => (
                  <div key={c.header} className="min-w-0">
                    <dt className="text-label text-muted">{c.header}</dt>
                    <dd>{c.cell(r)}</dd>
                  </div>
                ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

export function InputField({
  label,
  className,
  id,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-table font-medium text-ink">{label}</span>
      <input id={id} className={cx("field", className)} {...props} />
    </label>
  );
}

function renderInlineBold(text: string, keyPrefix: string): ReactNode[] {
  // Strictly splits **bold** into React <strong> nodes; never parses HTML (XSS-safe).
  const parts = text.split(/(\*\*[^*\n]+?\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-${idx}`} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
  });
}

export function SafeRichText({
  text,
  structured = false,
  className,
}: {
  text: string;
  structured?: boolean;
  className?: string;
}) {
  if (!structured) {
    return (
      <span className={cx("break-words", className)}>
        {renderInlineBold(text, "inline")}
      </span>
    );
  }

  const lines = text.split("\n");
  return (
    <div className={cx("space-y-1 break-words", className)}>
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        const headingMatch = trimmed.match(/^#{1,4}\s+(.*)$/);
        if (headingMatch) {
          return (
            <div key={i} className="pt-1 font-semibold text-ink">
              {renderInlineBold(headingMatch[1], `h-${i}`)}
            </div>
          );
        }
        const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1">
              <span className="mt-[0.15rem] select-none opacity-70">•</span>
              <span>{renderInlineBold(bulletMatch[1], `b-${i}`)}</span>
            </div>
          );
        }
        return <div key={i}>{renderInlineBold(trimmed, `p-${i}`)}</div>;
      })}
    </div>
  );
}
