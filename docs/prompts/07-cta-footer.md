# Brief 07: Final CTA and Footer

You are building TWO pieces: the **CTA** band and the **Footer**. Follow [00-shared-rules.md](00-shared-rules.md) and this brief exactly.

## Files

- `components/landing/Cta.tsx` + `styles/landing/cta.css` (prefix `cta-`), and `components/landing/Footer.tsx` + `styles/landing/footer.css` (prefix `foot-`). After `<Faq />`.

## CTA

- Full-width brand band, 140px padding top and bottom, centred.
- A 64px gold coin mark (`KoboMark`) above the title.
- Title (white): `Your first payment` / `takes ten seconds.`
- Line (white 85%): `Sign up, top up, and pay at the buttery today.`
- One button: white primary `Get Kobo` → `/app/register`.

## Footer

Sits on the band directly below the CTA (same background continues), in a white rounded panel (radius 28px, 24px inset from the screen edges, 48px padding).

- Four columns of small links (label in mono uppercase 12px `--green-600`, links 15px `--ink`):
  - `Product`: How it works, Features, For vendors, FAQ
  - `App`: Get Kobo, Log in, Telegram bot
  - `Team`: Fuhad, David, Habeeb (plain text, no links)
  - `Built for`: GDG OAU Builders Jam 2026 · Payments powered by Novac
- Below: a giant wordmark `Kobo` in Satoshi 900, `--green-600`, about 28vw wide on desktop, cropped by the bottom of the panel (only the top 70% visible).
- Stickers around the wordmark, each a small white card with `--ui-shadow`, slightly rotated: a gold coin, a `Paid ✓ ₦800` tag, an airplane icon chip, a `₦0 data` badge, a `Waiting to sync` pill. Desktop only; on ≤ 768px show two of them.
- Bottom line inside the panel: `© 2026 Kobo` left, `Test mode. No real money.` right, 13px muted.

## Done when

Matches at all widths; the wordmark never causes sideways scroll; every class starts with `cta-` or `foot-`.
