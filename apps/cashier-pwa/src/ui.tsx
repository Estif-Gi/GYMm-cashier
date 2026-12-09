import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { AlertCircle, CheckCircle2, RefreshCw, X } from "lucide-react";
import { errorText } from "./api";

export function ErrorBox({
  error,
  retry,
}: {
  error: string;
  retry?: () => void;
}) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
        <span>{error}</span>
      </div>
      {retry && (
        <button
          type="button"
          onClick={retry}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-900 hover:bg-red-100"
        >
          <RefreshCw className="h-4 w-4" />
          Retry
        </button>
      )}
    </div>
  );
}

export function SuccessBox({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950"
    >
      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
      <span>{message}</span>
    </div>
  );
}

export function Empty({ text = "No records found." }: { text?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 px-5 py-8 text-center text-sm text-slate-600">
      {text}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "success" | "danger" | "warning" | "accent";
}) {
  const styles: Record<string, string> = {
    neutral: "bg-slate-100 text-slate-800 border-slate-200",
    success: "bg-emerald-100 text-emerald-900 border-emerald-300",
    danger: "bg-red-100 text-red-900 border-red-300",
    warning: "bg-amber-100 text-amber-900 border-amber-300",
    accent: "gym-accent-pill border-transparent",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-sm font-semibold text-slate-800">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => prev?.focus?.();
  }, []);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(94vw,540px)] max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
    >
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        className="p-5 sm:p-6"
      >
        <header className="mb-4 flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="space-y-4">{children}</div>
      </motion.div>
    </dialog>
  );
}

export function ActionButton({
  children,
  onClick,
  className = "",
  disabled = false,
  variant = "secondary",
  type = "button",
}: {
  children: ReactNode;
  onClick: () => Promise<unknown>;
  className?: string;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger";
  type?: "button" | "submit";
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);

  const variantClasses =
    variant === "primary"
      ? "gym-primary-btn"
      : variant === "danger"
        ? "bg-red-700 text-white border-transparent hover:bg-red-800"
        : "border-slate-300 bg-white text-slate-900 hover:bg-slate-50";

  return (
    <div className="space-y-2">
      <button
        type={type}
        disabled={busy || disabled}
        onClick={async () => {
          if (lock.current) return;
          lock.current = true;
          setBusy(true);
          setError("");
          try {
            await onClick();
          } catch (e) {
            setError(errorText(e));
          } finally {
            lock.current = false;
            setBusy(false);
          }
        }}
        className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-base font-semibold transition disabled:cursor-not-allowed disabled:opacity-55 ${variantClasses} ${className}`}
      >
        {busy ? "Working…" : children}
      </button>
      <ErrorBox error={error} />
    </div>
  );
}

export const inputClassName =
  "w-full min-h-12 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-700 focus:outline-none";
