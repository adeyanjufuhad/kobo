"use client";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "../ui/Icon";

/** Vendor rejection: full-screen danger-soft, one plain sentence, one button. */
export function ErrorScreen({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <section className="w-error" role="alert">
      <Icon icon={Alert02Icon} size={48} className="w-error-icon" />
      <p className="w-error-msg">{message}</p>
      <button type="button" className="ui-btn ui-btn--primary" onClick={onAction} autoFocus>
        {actionLabel}
      </button>
    </section>
  );
}
