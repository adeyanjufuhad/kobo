# Design

**Owner:** Fuhad. **Code:** `apps/web` (`app/globals.css`, `styles/`, `components/`).
**Rules:** RULES.md UI-1 to UI-12 and TEXT-1 to TEXT-4.

Kobo's design follows the method Lumo used for its landing page and app: **a small set of tokens, strict rules, real product UI instead of illustrations, and one written brief per landing section** ([prompts/](prompts/README.md)). The look is Kobo's own (green and gold, money and campus), but the way of working is the same.

The screen-by-screen spec is in [SCREENS.md](SCREENS.md).

---

## 1. What we learned from Lumo's landing page

**Update, 10 December 2026:** the live landing page ([kobo-vert.vercel.app](https://kobo-vert.vercel.app)) is the visual reference for the whole product. Where this doc and the live page differed, the doc now follows the page: pill buttons with a soft shadow instead of ledges, one floating glass tab pill in the wallet, and the landing's motion (§7).

Studied from `Ferousco-dev/lumo` (`docs/DESIGN.md`, `docs/prompts/*`, `RULE.md` UI and TEXT rules, `src/styles/base/tokens.css`, `docs/screens/landing-*.png`).

| Lumo does | Why it works | Kobo does |
|---|---|---|
| A bright brand band (blue sky with pixel clouds) in the hero, the CTA and the wide feature tiles, and nowhere else | One memorable image, used sparingly, so the page has an identity without decoration everywhere | A deep green band with a soft pixel-grid of gold "kobo coins" in the hero, CTA and wide tiles |
| The hero shows the **real product** in a browser window | Visitors see what they get, not a promise | The hero shows **two real phone screens**: vendor "Paid ✓" and student "Show this code", with an airplane-mode icon in both status bars |
| Every feature tile illustrates with **real UI** (windows, cards, chat bubbles) cropped by the tile edge | Looks like a product, not a template | Every tile shows a real Kobo screen or card |
| Few words: one title and **one line** per tile | Easy to scan | Same |
| A "split head" for sections: small mono uppercase label, big two-line title on the left, one short line on the right | Consistent rhythm, strong hierarchy | Same component, `SplitHead` |
| Satoshi for text, JetBrains Mono for numbers and code, Hugeicons for icons; never Inter, Lucide or emoji | One voice | Same fonts and icon set, plus Instrument Serif italic for one line of the footer heading |
| Only things you **press** look pressable; information cards are flat | You can tell at a glance what's tappable | Pill buttons with an inset top highlight and a soft green drop shadow that scale down on press; cards are flat with a hairline. No blur or glass except the wallet's floating tab pill |
| One primary button per screen | No doubt about what to do | Same |
| Copy run through a **humanizer** pass: no em dashes, no hype words, no "not X but Y", no triads | Sounds like a person | Same (TEXT-1) |
| A giant wordmark in the footer with playful stickers around it | A confident ending | Giant "Kobo" wordmark with stickers: a coin, a "Paid ✓" tag, an airplane, a "₦0 data" badge |
| Prefixed class names per section so styles never clash | Many people can work on one page safely | Same: `hero-`, `how-`, `ft-`, `ven-`, `safe-`, `faq-`, `cta-`, `foot-`, and `w-` for the wallet |
| A written brief per section before building it | Agents and people build exactly the same thing | [prompts/](prompts/README.md) |

## 2. Tokens

In `apps/web/app/tokens.css`, imported first by `globals.css`. No other colours anywhere (UI-6).

```css
:root {
  /* Brand */
  --green-900: #05301f;
  --green-800: #073f29;
  --green-700: #0a5236;
  --green-600: #0b6e4f;   /* primary */
  --green-500: #12875f;
  --green-100: #e3f4ec;
  --green-50:  #f1faf5;
  --gold-500:  #f2b632;   /* accent: coins, highlights */
  --gold-100:  #fdf3d9;

  /* Ink and surfaces */
  --ink:      #0d1f17;
  --ink-soft: #2e4a3d;
  --ink-mute: #5b7268;
  --line:     rgba(13, 31, 23, 0.09);
  --paper:    #f6f9f7;
  --mist:     #e7eeea;
  --white:    #ffffff;

  /* States */
  --success:      #12875f;
  --success-soft: #e3f4ec;
  --danger:       #b42318;
  --danger-soft:  #fde8e6;
  --warn:         #b54708;
  --warn-soft:    #fef0c7;

  /* Depth */
  --ledge:       #d3ddd8;   /* under raised neutral tiles */
  --ledge-green: #06432c;   /* under primary buttons */
  --card-shadow:   0 1px 2px rgb(13 31 23 / .06), 0 8px 24px -12px rgb(13 31 23 / .18);
  --dialog-shadow: 0 2px 6px rgb(13 31 23 / .08), 0 24px 60px -20px rgb(13 31 23 / .35);
  --ui-shadow:     0 0 0 .5px rgb(0 0 0 / .12), 0 24px 44px -20px rgb(5 48 31 / .45);  /* product UI inside tiles */

  /* Focus */
  --focus-ring:    inset 0 0 0 1.5px rgb(11 110 79 / .55);
  --focus-outline: 2px solid rgb(11 110 79 / .45);

  /* Type */
  --font:      "Satoshi", ui-sans-serif, system-ui, -apple-system, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace;

  /* Shape and motion */
  --pill: 999px;
  --r-card: 18px;
  --r-tile: 26px;
  --ease: cubic-bezier(.2, .7, .2, 1);
}
```

Fonts: Satoshi (free from Fontshare; check its licence before shipping) and JetBrains Mono (OFL), both self-hosted with `next/font` so they're precached and work offline. Instrument Serif italic (OFL) is used for one line of the landing footer heading only (UI-2).

The landing added these tokens, all in `app/tokens.css`: `--ink-strong` and `--ink-sub` for big titles and hero lines, `--tile` and `--chip` for tiles and small pills, `--cream` for stickers, `--sky-1` to `--sky-5` for the brand band, and `--font-display-serif`.

An **Illustration** group at the end of `tokens.css` holds colours that appear only inside drawn things: the dark phone, the browser window, the USSD screen, the footer hills, other brands' marks (Telegram, the window's traffic lights). Never use them for the page's own text, buttons or cards. Translucent colours are written `color-mix(in srgb, var(--token) N%, transparent)`. Canvas and WebGL can't read `var()`, so they read tokens at runtime with `lib/css-color.ts`, and the link-preview image reads `tokens.css` at build time.

Allowed exceptions to UI-6: black and transparent in alpha masks (`mask-image`), which only set opacity, and the React Bits components' own fallback defaults, which Kobo always overrides.

## 3. Type scale

| Use | Size / line height | Weight | Notes |
|---|---|---|---|
| Hero title | 56/60 desktop, 38/42 phone | 700 | letter-spacing −0.03em, two lines max |
| Section title | 40/44, 30/34 | 700 | −0.025em |
| Card title | 19/24 | 700 | −0.02em |
| Body | 16/24 | 500 | `--ink-soft` |
| Small | 14.5/20 | 500 | `--ink-mute` |
| Label (eyebrow) | 12/16 | 600 | mono, uppercase, letter-spacing 0.06em, `--green-600` |
| Money, big | 44/48 | 700 | mono, tabular figures |
| Money, inline | inherit | 600 | mono, tabular figures, never wraps (UI-10) |

## 4. Components

| Component | Look | Used for |
|---|---|---|
| `Button` primary | `--green-600` fill, white text, 50px tall, pill, inset top highlight and a soft green drop shadow; scales to 0.97 on press | The one main action per screen |
| `Button` secondary | white fill, `--ink` text, hairline and a soft drop shadow | Second action |
| `Button` quiet | text only, `--green-600` | Tertiary links |
| `Card` | white, `--r-card`, `--card-shadow`, flat, 20px padding | Information |
| `Tile` | `--r-tile`, art area on top, text below | Landing bento |
| `MoneyText` | mono, tabular, `formatKobo` | Every amount |
| `StatusPill` | pill, 13px, soft background | Paid offline · Waiting to sync · Settled · Failed |
| `OfflinePill` | top of wallet screens: dot + "Offline · ₦1,200 ready" | Network state without alarm |
| `SplitHead` | eyebrow + two-line title left, one line right | Landing sections |
| `PhoneFrame` | rounded device outline with a status bar (time, airplane icon) | Landing art |
| `QrShow` | QR in a white card, at least 280px, quiet zone 4 modules, amount and name under it | Request and token codes |
| `QrScan` | full-width camera, rounded mask, torch toggle if supported, "Paste code" in dev | Scanning |
| `AmountPad` | 3×4 grid of raised keys, big mono amount above | Vendor amount, load amount |
| `PinPad` | 4 dots + number keys | Confirm payment |
| `PaidScreen` | full-screen `--green-600`, white check, amount in 56px mono, name, "Next customer" button | Vendor success |
| `ErrorScreen` | full-screen `--danger-soft`, plain sentence, one button | Vendor rejection |
| `Dialog` | white, `--dialog-shadow`, no ledge; destructive dialogs focus "Stay" | Confirmations |

## 5. Icons

Hugeicons only (`@hugeicons/react` + `@hugeicons/core-free-icons`), through one `Icon` component. Check a name exists before using it. Never Lucide, never emoji as icons (UI-3). Useful ones (verify names): airplane mode, QR code, scan, wallet, check circle, alert, bank, telegram, shield, clock, wifi off.

## 6. Layout

- Wallet: one column, max width 480px, 20px side padding, centred on bigger screens. Bottom area holds the primary button within thumb reach.
- Landing: max width 1200px, 24px side padding, sections 120px apart on desktop, 80px on phones.
- Bento: 12 columns, 16px gap; 2 columns at ≤ 900px; 1 column at ≤ 560px. No sideways scroll at 360px (UI-4).

## 7. Motion

- Buttons scale to 0.97 on press in about 160ms with a strong ease-out. Screens slide 12px and fade in 180ms with `--ease`. Wallet microinteractions follow the `emil-design-eng` rules: hovers only with a real pointer, entrances from 0.95 or more with opacity, transitions for anything that can be triggered again.
- **Paid ✓**: the check draws in 240ms, the amount counts up in 300ms, one short sound, 200ms vibration.
- Respect `prefers-reduced-motion`: no slides, no count-up; the sound and vibration stay (they're feedback, not decoration).
- The landing page animates with `gsap` and `motion` through a few React Bits components (dither band, blur-in text, counters, rotating text, spotlight cards). Everything stops under `prefers-reduced-motion`.

## 8. Writing (TEXT rules in practice)

- Short and warm. One idea per sentence. Say what the person can do.
- **Humanizer checks:** no em or en dashes, no "not X but Y", no "unlock / seamless / empower / elevate / revolutionise", no triads for rhythm, no exclamation marks outside mock UI text, no filler ("simply", "just", "actually").
- Use the same word for the same thing everywhere: *offline money* (never "allowance" on screen), *top up*, *pay*, *receive*, *cash out*, *waiting to sync*, *settled*.
- Never tell users how Kobo works inside: no "ledger", "token", "signature", "webhook", "Groq", "Novac API" on screens (TEXT-3). The landing page may say "Payments powered by Novac".
- Money is always `₦1,250`, never `N1250` or `1,250 naira`. Kobo amounts never show decimals unless they exist (`₦1,293.50`).

## 9. Not allowed

Purple or rainbow gradients, glassmorphism and blur (except the wallet's floating tab pill), the brand band behind body text, more than one primary button on a screen, stock photos, clip-art, drawn people, made-up numbers on real screens, Inter, Lucide, emoji icons, carousels, auto-playing video.

## 10. Accessibility

- Contrast: body text ≥ 4.5:1; white on `--green-600` passes for large text and buttons. Check with a contrast tool.
- Every control is a real `<button>` or `<a>`, with a label. Icon-only buttons have `aria-label`.
- Focus: `--focus-outline` on buttons and links, `--focus-ring` on fields (UI-8). Never remove focus styles.
- The camera screen always offers a non-camera path (type the code, or paste in dev).
- `PaidScreen` and `ErrorScreen` announce their message with `role="status"` / `role="alert"`.

## 11. Skills and tools for building the UI

- **Section briefs** in [prompts/](prompts/README.md): give the brief, not a vague request, to whoever (or whichever agent) builds a section.
- **Humanizer pass** on every piece of copy (by hand or with a humanizer skill if you have one).
- Design-review skills available in Claude Code sessions can help check the result against this doc, for example a frontend taste or web-interface-guidelines review. They don't replace this doc; this doc wins where they disagree.
