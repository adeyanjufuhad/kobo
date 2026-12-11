"use client";
import { tick } from "../../lib/haptics";
import { DeletePutBackIcon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"] as const;

/**
 * Four dots and number keys. Calls onComplete on the 4th digit, then clears.
 * Works with the keyboard too (digits and Backspace).
 */
export function PinPad({
  onComplete,
  disabled = false,
  label = "PIN",
}: {
  onComplete: (pin: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  const [pin, setPin] = useState("");

  const press = (key: string) => {
    if (disabled) return;
    if (key === "back") return setPin(pin.slice(0, -1));
    const next = pin + key;
    if (next.length < 4) return setPin(next);
    setPin("");
    onComplete(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("back");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="ui-pinpad">
      <div className="ui-pin-dots" role="status" aria-label={`${label}: ${pin.length} of 4 digits`}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`ui-pin-dot ${i < pin.length ? "is-on" : ""}`} />
        ))}
      </div>
      <div className="ui-keys">
        {KEYS.map((k) =>
          k === "" ? (
            <span key="blank" />
          ) : (
            <button
              key={k}
              type="button"
              className="ui-key"
              disabled={disabled}
              onClick={() => {
                tick();
                press(k);
              }}
              aria-label={k === "back" ? "Delete last digit" : k}
            >
              {k === "back" ? <Icon icon={DeletePutBackIcon} size={24} /> : k}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
