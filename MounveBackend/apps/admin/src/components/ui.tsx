"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";

export function Notice({ tone = "info", children }: { tone?: "info" | "warning" | "error"; children: ReactNode }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === "error" ? "alert" : undefined}>
      {children}
    </div>
  );
}

/** The state of something loading, failed or empty. Renders nothing once there is content. */
export function LoadState({ error, reload, waiting }: { error?: string; reload: () => void; waiting: boolean }) {
  if (error) {
    return (
      <Notice tone="error">
        <span>{error}</span>
        <button type="button" className="btn btn-quiet" onClick={reload}>
          Try again
        </button>
      </Notice>
    );
  }
  return waiting ? <p className="muted" role="status">Loading…</p> : null;
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string, hintId?: string) => ReactNode }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id, hintId)}
      {hint && (
        <p className="hint" id={hintId}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function Swatch({ hex }: { hex: string }) {
  return <span className="swatch" style={{ background: hex }} aria-hidden="true" />;
}

/** A modal form. It stays open, showing the error, if the action fails. */
export function FormDialog({
  title,
  submitLabel,
  danger,
  busy,
  error,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  submitLabel: string;
  danger?: boolean;
  busy: boolean;
  error?: string;
  onSubmit: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <h2 id={titleId}>{title}</h2>
        {children}
        {error && <Notice tone="error">{error}</Notice>}
        <div className="actions">
          <button type="submit" className={`btn ${danger ? "btn-danger" : "btn-primary"}`} disabled={busy}>
            {busy ? "Working…" : submitLabel}
          </button>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Close
          </button>
        </div>
      </form>
    </dialog>
  );
}

const ToastContext = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; id: number }>();
  const show = useCallback((text: string) => setToast({ text, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(undefined), 6000);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-area" role="status">
        {toast && <p className="toast" key={toast.id}>{toast.text}</p>}
      </div>
    </ToastContext.Provider>
  );
}
