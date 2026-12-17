"use client";

import React from "react";
import { AlertCircle, Loader2 } from "lucide-react";

import {
  Button,
  Card,
  EmptyState as CoreEmptyState,
  InputField,
  PageHeader,
  SafeRichText,
  StatusBadge,
} from "@/components/ui/core";
import { Modal } from "@/components/ui/overlay";
import { genericStatusTone } from "@/lib/mappers";
import { humanize } from "@/lib/utils";
import { cx } from "@/lib/utils/format";

export { Card, Button, PageHeader, Modal, InputField, SafeRichText };

export function Badge({
  children,
  status,
  className,
}: {
  children: React.ReactNode;
  status?: string;
  className?: string;
}) {
  return (
    <StatusBadge
      tone={status ? genericStatusTone(status) : "neutral"}
      className={className}
    >
      {children}
    </StatusBadge>
  );
}

export function StatusPill({
  label,
  status,
}: {
  label: string;
  status: string;
}) {
  const dotColor =
    status === "connected" || status === "configured" || status === "ok"
      ? "bg-success"
      : status === "disabled"
        ? "bg-slate-400"
        : status === "unconfigured" || status === "degraded"
          ? "bg-warning"
          : "bg-danger";
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-label font-medium text-ink"
      title={`${label}: ${humanize(status)}`}
    >
      <span className={cx("size-2 rounded-full", dotColor)} />
      <span>{label}</span>
      <span className="hidden text-muted sm:inline">· {humanize(status)}</span>
    </span>
  );
}

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-table text-muted">
      <Loader2 className="size-4 animate-spin text-accent" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-table text-red-800"
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="size-4 shrink-0 text-danger" aria-hidden />
        <span>{message}</span>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return <CoreEmptyState title={title} hint={description} action={action} />;
}
