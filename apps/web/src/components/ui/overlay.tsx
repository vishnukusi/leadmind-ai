"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";

import { cx } from "@/lib/utils/format";
import { Button, IconButton } from "./core";

// Native <dialog> gives focus trapping, Escape dismissal, and focus return with zero extra deps.
function Dialog({
  open,
  onClose,
  title,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={cx("flex-col bg-surface p-0 text-ink open:flex", className)}
    >
      {open ? (
        <>
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line py-2 pl-5 pr-2">
            <h2 id={id} className="text-section font-semibold">
              {title}
            </h2>
            <IconButton label="Close" onClick={onClose}>
              <X className="size-4" />
            </IconButton>
          </header>
          <div className="min-h-0 overflow-y-auto p-5">{children}</div>
        </>
      ) : null}
    </dialog>
  );
}

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
};

export const Modal = (p: DialogProps) => (
  <Dialog
    {...p}
    className="max-h-[90dvh] w-[min(34rem,calc(100vw-1.5rem))] rounded-lg border border-line"
  />
);

export const Drawer = ({
  side = "right",
  ...p
}: DialogProps & { side?: "left" | "right" }) => (
  <Dialog
    {...p}
    className={cx(
      "m-0 h-dvh max-h-none w-[min(22rem,88vw)]",
      side === "right" ? "ml-auto" : "mr-auto"
    )}
  />
);

export function ConfirmationDialog({
  open,
  title,
  body,
  confirmLabel,
  danger = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-body text-muted">{body}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant={danger ? "danger" : "primary"}
          onClick={() => {
            onClose();
            void onConfirm();
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

type Toast = { id: number; text: string; error?: boolean };
const ToastContext = createContext<(text: string, error?: boolean) => void>(
  () => {}
);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, error?: boolean) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, error }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col gap-2"
      >
        {toasts.map((t) => (
          <p
            key={t.id}
            className={cx(
              "rounded-md px-4 py-3 text-table font-medium text-white",
              t.error ? "bg-danger" : "bg-ink"
            )}
          >
            {t.text}
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Runs an authenticated API action and reports outcome via toast. */
export function useAction() {
  const toast = useToast();
  return useCallback(
    async (run: () => Promise<unknown>, done: string) => {
      try {
        await run();
        toast(done);
        return true;
      } catch (e) {
        toast(e instanceof Error ? e.message : "Action failed.", true);
        return false;
      }
    },
    [toast]
  );
}
