"use client";

import { useId, useState } from "react";
import { Add01Icon, Remove01Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import ShinyText from "@/components/reactbits/ShinyText";

const FAQS = [
  [
    "How can I pay with no data?",
    "Before you go offline, you load some offline money onto your phone. Paying uses only your camera and screen, so it works with no data or signal.",
  ],
  [
    "How does the vendor know I really paid?",
    "Their phone checks your payment code on the spot. A fake or changed code is refused.",
  ],
  [
    "When does the vendor get the money?",
    "In their Kobo wallet, as soon as either phone is back online. Cash-outs to a bank open once Novac approves our server.",
  ],
  [
    "What if I lose my phone?",
    "Every payment needs your PIN. Your offline money is small, and you can still sign in on a new phone to see your wallet.",
  ],
  [
    "How much can I keep offline?",
    "Up to ₦5,000, and up to ₦2,000 in one payment. It lasts three days, then goes back to your wallet.",
  ],
  [
    "How do I add money?",
    "Pay with a card on Novac's secure page, or send a transfer to your own Kobo account number.",
  ],
  ["Does it cost anything?", "It's free for students. Vendors pay 0.5% of each payment."],
  [
    "Is this real money?",
    "Yes. Kobo is a small pilot for the GDG OAU Builders Jam, so only add what you need. One card top-up is ₦100 to ₦5,000.",
  ],
] as const;

const BOT_URL = process.env.NEXT_PUBLIC_TELEGRAM_BOT_URL ?? "#";

export function Faq() {
  const [open, setOpen] = useState(0);
  const base = useId();

  return (
    <section className="section" id="faq" aria-labelledby="faq-title">
      <div className="faq-layout">
        <div className="faq-side">
          <span className="faq-eyebrow">
            <ShinyText text="FAQ" color="var(--green-600)" shineColor="var(--mint)" speed={2.6} />
          </span>
          <h2 id="faq-title" className="split-title">
            Questions,
            <br />
            answered.
          </h2>
          <p className="faq-sub">
            Still stuck?{" "}
            <a className="faq-link" href={BOT_URL}>
              Message us on Telegram
            </a>
          </p>
        </div>

        <div className="faq-list">
          {FAQS.map(([q, a], i) => {
            const isOpen = open === i;
            const qid = `${base}-q${i}`;
            const aid = `${base}-a${i}`;
            return (
              <div key={q} className={`faq-item ${isOpen ? "faq-item-open" : ""}`}>
                <h3 className="faq-heading">
                  <button
                    id={qid}
                    type="button"
                    className="faq-q"
                    aria-expanded={isOpen}
                    aria-controls={aid}
                    onClick={() => setOpen(isOpen ? -1 : i)}
                  >
                    {q}
                    <span className="faq-icon">
                      <Icon icon={isOpen ? Remove01Icon : Add01Icon} size={16} strokeWidth={2.2} />
                    </span>
                  </button>
                </h3>
                <div
                  id={aid}
                  role="region"
                  aria-labelledby={qid}
                  className="faq-a"
                  hidden={!isOpen}
                >
                  <p>{a}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
