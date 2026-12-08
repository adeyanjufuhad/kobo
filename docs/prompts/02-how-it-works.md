# Brief 02: How it works

You are building ONE section, **How it works**. Follow [00-shared-rules.md](00-shared-rules.md) and this brief exactly. Don't touch other sections.

## Files

- Create `components/landing/HowItWorks.tsx` and `styles/landing/how.css` (prefix `how-`).
- Add `<HowItWorks />` after `<Hero />` in `app/page.tsx`.
- Markup: `<section className="how-section" id="how" aria-labelledby="how-title">`.

## Heading

Centred (not split) for this section only:
- Label: `How it works`
- Title: `Three steps.` / `No data needed for the last two.`

## Layout

Three tiles in a row (desktop), gap 16px, margin-top 48px. Each tile: radius `--r-tile`, art area 300px tall on top, text below (`padding: 20px 26px 24px`). Tile 1 and 3 art backgrounds: flat `--green-50`. Tile 2 art: the brand band.

Under each tile: a mono number `01`, `02`, `03` (12px, `--green-600`), title (19px 700), one line (14.5px `--ink-mute`).

## The tiles (exact copy and UI)

1. **Top up once**
   - Line: `Send money to your own Kobo account number from any bank, or by USSD.`
   - Art: a `PhoneFrame` cropped by the bottom edge, showing the Top up screen: label `Your Kobo account`, a white card with `Bank` `Partner bank` (replace with the real bank name Novac returns once David confirms it), `Account number` `0123 456 789` (mono, with a copy icon), `Name` `Kobo / Tolu Adebayo`; below it a green `StatusPill` `₦3,000 received` with a check.

2. **Scan and pay offline**
   - Line: `The vendor shows a code. You scan it and show yours back.`
   - Art (on the band): two small phone cards facing each other. Left: a QR card with `Mama Tolu · ₦800`. Right: a QR card with `Tolu · ₦800`. Between them two small arrows (Hugeicons) going opposite ways and a white pill at the top: airplane icon + `Airplane mode`.

3. **It settles by itself**
   - Line: `When a phone is back online, the money moves. Vendors cash out to their bank.`
   - Art: a white card list (`--ui-shadow`) titled `Today` with three rows: `Tolu ₦800 Settled` (green pill), `Seun ₦500 Settled` (green pill), `Kemi ₦300 Waiting to sync` (gold pill). Under the list, a small card: bank icon + `Cash out ₦1,600 to GTBank ••42` with a primary mini button `Cash out`.

## Responsive

- ≤ 900px: tiles stack, art 260px tall.
- No sideways scroll at 360px.

## Done when

Matches at all five widths; the band appears only in tile 2's art; every class starts with `how-`.
