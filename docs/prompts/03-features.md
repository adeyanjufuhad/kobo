# Brief 03: Features bento

You are building ONE section, **Features**. Follow [00-shared-rules.md](00-shared-rules.md) and this brief exactly.

## Files

- Create `components/landing/Features.tsx` and `styles/landing/features.css` (prefix `ft-`).
- Add `<Features />` after `<HowItWorks />`.
- Markup: `<section className="ft-section" id="features" aria-labelledby="ft-title">`.

## Heading (SplitHead)

- Label: `Features`
- Title: `Built for the counter` / `at the buttery.`
- Right line: `Every part of Kobo was made for a busy queue with no network.`

## Layout: mixed bento

- Desktop: 12 columns, gap 16px, margin-top 48px.
  - Row 1: **Works in airplane mode** (span 7) | **Paid in a second** (span 5)
  - Row 2: **Offline money** (span 4) | **Ask in Pidgin** (span 4) | **Cash out daily** (span 4)
  - Row 3: **Nobody pays twice** (span 7) | **Top up by USSD** (span 5)
- Tile: radius `--r-tile`, `overflow: hidden`. Art area on top (300px desktop), text block `padding: 20px 26px 24px`.
- Wide tiles (span 7): brand band art background. Others: flat `--green-50`, no border, no shadow.
- Title 19px/700, −0.02em, `--ink`; line 14.5px `--ink-mute`, one line on desktop if possible.

## The 7 tiles (exact copy and UI)

1. **Works in airplane mode** (wide, band)
   - Line: `Pay and get paid with no data and no signal.`
   - UI: a `PhoneFrame` cropped at the bottom-right, status bar with a big airplane icon; screen shows the student home: `Offline money` label, `₦1,200` big mono, `ready to spend offline` under it, a primary button `Pay`, and two recent rows `Mama Tolu ₦800 Paid offline` and `SUB Printing ₦300 Settled`.

2. **Paid in a second** (`--green-50`)
   - Line: `The vendor's phone checks the payment on the spot.`
   - UI: a white card shaped like the `PaidScreen` thumbnail: green circle with a white check, `₦800`, `from Tolu`, and a tiny mono timer chip `0.4s`.

3. **Offline money** (`--green-50`)
   - Line: `Load up to ₦5,000 onto your phone for three days.`
   - UI: white card: label `Load offline money`, a slider track (static) with the knob at ₦2,000, value `₦2,000` mono, and a row of chips `₦500` `₦1,000` `₦2,000` (selected, green) `₦5,000`.

4. **Ask in Pidgin** (`--green-50`)
   - Line: `Vendors ask the Kobo bot how their day went.`
   - UI: a Telegram-style chat card (white, rounded bubbles, no Telegram logo): user bubble `How much I don make today?`; bot bubble `You don make ₦14,200 today from 17 payments.`; a small chip under it `/cashout`.

5. **Cash out daily** (`--green-50`)
   - Line: `Move your money to any Nigerian bank.`
   - UI: white card: bank icon, `GTBank ••42`, amount `₦14,129` mono, primary mini button `Cash out`, and a green pill `Sent` with a check.

6. **Nobody pays twice** (wide, band)
   - Line: `Every payment is signed and numbered, so copies get caught.`
   - UI: two white receipt cards overlapping, both labelled `Payment #2`, one with a red pill `Copy caught` and a shield icon on a third small card: `Account paused for review`. Plain, calm, no red background.

7. **Top up by USSD** (`--green-50`)
   - Line: `No data? Dial your bank's code to add money.`
   - UI: a feature-phone-style dialog card (grey screen, mono text): `Transfer ₦3,000 to 0123456789 Kobo/Tolu?` with `1. Yes` `2. No`.

## Responsive

- ≤ 900px: 2 columns, wide tiles span 2.
- ≤ 560px: 1 column, art 260px.

## Done when

Matches at all widths, no empty gaps under cropped UI, every class starts with `ft-`.
