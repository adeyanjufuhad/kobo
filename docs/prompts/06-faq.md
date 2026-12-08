# Brief 06: FAQ

You are building ONE section, **FAQ**. Follow [00-shared-rules.md](00-shared-rules.md) and this brief exactly.

## Files

- `components/landing/Faq.tsx`, `styles/landing/faq.css` (prefix `faq-`). After `<Safety />`.
- Markup: `<section className="faq-section" id="faq" aria-labelledby="faq-title">`.

## Layout

Two columns on desktop (4 / 8).

- Left (sticky at top 96px): label `FAQ`, title `Questions,` / `answered.`, small line `Still stuck?` + quiet link `Message us on Telegram` → the bot link from `NEXT_PUBLIC_TELEGRAM_BOT_URL`.
- Right: an accordion of white rows (radius 16px, `--card-shadow`, gap 10px). Each row is a `<button aria-expanded>` with the question (16px 700) and a plus icon that turns into a minus; the answer (15px `--ink-soft`) appears below. The first one starts open. Only one open at a time.

## Questions and answers (exact)

1. **How can I pay with no data?** / Before you go offline, you load some offline money onto your phone. Paying uses only your camera and screen, so it works with no data or signal.
2. **How does the vendor know I really paid?** / Their phone checks your payment code on the spot. A fake or changed code is refused.
3. **When does the vendor get the money?** / As soon as either phone is back online. Then they can cash out to their bank.
4. **What if I lose my phone?** / Every payment needs your PIN. Your offline money is small, and you can still sign in on a new phone to see your wallet.
5. **How much can I keep offline?** / Up to ₦5,000, and up to ₦2,000 in one payment. It lasts three days, then goes back to your wallet.
6. **How do I add money?** / Send a transfer to your own Kobo account number from any bank app, or use your bank's USSD code.
7. **Does it cost anything?** / It's free for students. Vendors pay 0.5% of each payment.
8. **Is this real money?** / Not yet. Kobo is in test mode for the GDG OAU Builders Jam.

## Responsive

≤ 900px: one column; the left block is no longer sticky.

## Done when

Keyboard works (Tab, Enter, Space); `aria-expanded` and `aria-controls` are right; every class starts with `faq-`.
