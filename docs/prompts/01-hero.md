# Brief 01: Header and Hero

You are building TWO pieces of the Kobo landing page: the **Header** and the **Hero**. Follow [00-shared-rules.md](00-shared-rules.md) and this brief exactly.

## Files

- Create `components/landing/Header.tsx`, `components/landing/Hero.tsx`.
- Create `styles/landing/header.css` (prefix `hdr-`) and `styles/landing/hero.css` (prefix `hero-`).
- Render both at the top of `app/page.tsx`.

## Header

- Sticky, 64px tall, white at 92% opacity once scrolled (no blur, no glass; just a solid white with a 1px `--line` bottom edge after 8px of scroll). Transparent with white text while over the hero band.
- Left: wordmark "Kobo" in Satoshi 700, 22px, plus a 22px gold coin mark (a circle `--gold-500` with a small "k" cut out; make it an inline SVG in `components/ui/KoboMark.tsx`).
- Centre links (desktop only): `How it works` (#how), `Features` (#features), `For vendors` (#vendors), `FAQ` (#faq).
- Right: quiet link `Log in` → `/app/login`, primary button `Get Kobo` → `/app/register`.
- ≤ 768px: links hide; a menu button (Hugeicons menu icon, `aria-label="Menu"`) opens a full-width white sheet with the four links and both buttons stacked.

## Hero

Full-width brand band (see shared rules), padding 120px top / 0 bottom on desktop, content centred, max width 1100px.

### Copy (exact)

- Eyebrow pill (white at 14% on the band, white text, mono 12px uppercase): `GDG OAU Builders Jam 2026`
- Title (white, two lines): `Pay without data.` / `Even in airplane mode.`
- Line (white at 85%, 18px, max 560px): `Kobo lets you pay any vendor on campus with no network. Top up once, scan, and it settles when you're back online.`
- Buttons: primary on white (white fill, `--green-700` text, `--ledge` ledge) `Get Kobo` → `/app/register`; secondary ghost (white text, 1.5px white at 40% outline only on this band) `See how it works` → `#how`.
- Under the buttons, small white at 70%: `Free for students. Payments powered by Novac.`

### The art (most important part)

Below the copy, 64px gap, two `PhoneFrame`s side by side, overlapping the bottom edge of the band by 120px (the band ends behind their middle, and the page continues `--paper` underneath). Left phone tilted −4°, right phone +4°, gap 32px, each 300px wide on desktop.

Both phones' status bars show `9:41`, an **airplane icon** and no signal bars. This is the point of the page; make the airplane icon clearly visible.

**Left phone: the student, "Show this to Mama Tolu"**
- Small top label: `Paying` (mono, `--ink-mute`)
- Vendor name: `Mama Tolu` (19px, 700)
- A white card with a real QR code (generate a static QR of the text `KOBO1.demo` with the `qrcode` package at build time, or embed it as an SVG), 220px.
- Under it: `₦800` (MoneyText, 32px) and a `StatusPill`: `Ready to scan`.
- Bottom: `OfflinePill`: `Offline · ₦1,200 left`.

**Right phone: the vendor, "Paid ✓"**
- The whole screen is the `PaidScreen` look: `--green-600` background, a white check in a circle, `₦800` in white 48px mono, `from Tolu` under it, and a white button `Next customer` with a green ledge.
- Top: `OfflinePill` in white: `Offline · saved, will sync`.

A thin dashed gold line (2px, `--gold-500`, dash 6/6) arcs from the left phone's QR to the right phone's camera notch, with a tiny label in a white pill at its middle: `No network`. On ≤ 768px, the arc is hidden.

### Responsive

- ≤ 1024px: phones 260px wide.
- ≤ 768px: title 38/42, phones stack into one centred pair at 200px each, overlapping 24px, no tilt on the left phone.
- ≤ 390px: only the right (vendor) phone shows, 240px wide, centred.

### Accessibility

- Section `aria-labelledby="hero-title"`; the phones' wrapper is `aria-hidden="true"` and the section has a visually hidden sentence: `Two phones in airplane mode: a student shows a payment code and the vendor's phone shows Paid, 800 naira.`

## Done when

- Matches the brief at 1440, 1024, 768, 390 and 360px.
- Lighthouse accessibility ≥ 95 for the page.
- No class without the `hdr-` or `hero-` prefix in the new CSS.
