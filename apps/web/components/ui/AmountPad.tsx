"use client";
import { tick } from "../../lib/haptics";
import { DeletePutBackIcon } from "@hugeicons/core-free-icons";
import { useEffect } from "react";
import { Icon } from "./Icon";
import { MoneyText } from "./MoneyText";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "back"] as const;

/** Whole naira in, kobo out. Big mono amount above a 3×4 grid of raised keys. */
export function AmountPad({
  valueKobo,
  onChange,
  maxNaira = 999_999,
}: {
  valueKobo: number;
  onChange: (kobo: number) => void;
  maxNaira?: number;
}) {
  const naira = Math.floor(valueKobo / 100);

  const press = (key: string) => {
    let digits = naira === 0 ? "" : String(naira);
    digits = key === "back" ? digits.slice(0, -1) : digits + key;
    const next = Number(digits || "0");
    if (next > maxNaira) return;
    onChange(next * 100);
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
    <div className="ui-amountpad">
      <div className="ui-amount" aria-live="polite">
        <MoneyText kobo={valueKobo} size="huge" />
      </div>
      <div className="ui-keys">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            className="ui-key"
            onClick={() => {
              tick();
              press(k);
            }}
            aria-label={k === "back" ? "Delete last digit" : k}
          >
            {k === "back" ? <Icon icon={DeletePutBackIcon} size={24} /> : k}
          </button>
        ))}
      </div>
    </div>
  );
}
