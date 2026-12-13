"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A modal confirmation on the native <dialog> (focus trap and Escape for free).
 * `cancelLabel` gets focus first, so destructive dialogs focus "Stay" (DESIGN.md §4).
 */
export function Dialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  destructive = false,
  className,
  label,
}: {
  open: boolean;
  title?: string;
  children: ReactNode;
  confirmLabel?: string;
  cancelLabel: string;
  onConfirm?: () => void;
  onCancel: () => void;
  destructive?: boolean;
  /** Extra classes, e.g. a sheet layout. */
  className?: string;
  /** The accessible name when there's no visible title. */
  label?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
      cancelRef.current?.focus();
    } else if (!open && d.open) {
      if (typeof d.close === "function") d.close();
      else d.removeAttribute("open");
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`ui-dialog ${className ?? ""}`}
      aria-label={title ?? label}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      {open && (
        <>
          {title && <h2 className="ui-dialog-title">{title}</h2>}
          <div className="ui-dialog-body">{children}</div>
          <div className="ui-dialog-actions">
            <button
              ref={cancelRef}
              type="button"
              className="ui-btn ui-btn--secondary"
              onClick={onCancel}
            >
              {cancelLabel}
            </button>
            {confirmLabel && onConfirm && (
              <button
                type="button"
                className={`ui-btn ${destructive ? "ui-btn--danger" : "ui-btn--primary"}`}
                onClick={onConfirm}
              >
                {confirmLabel}
              </button>
            )}
          </div>
        </>
      )}
    </dialog>
  );
}
