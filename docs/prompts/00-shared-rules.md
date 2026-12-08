# Shared rules for every landing section

Paste this file above every section brief when you hand it to someone. Breaking any rule means redoing the section.

## Project

- Repo: `kobo`. Web app: `apps/web` (Next.js App Router, TypeScript, Tailwind available but section styles go in CSS files). Run with `pnpm --filter web dev` (port 3000).
- Kobo is a campus wallet for OAU that works with no data and no network. Students pay vendors by QR code even in airplane mode; it settles when a phone is back online; money comes in and goes out through Novac.
- The landing page is `app/page.tsx`. Sections are components in `components/landing/`. Styles are one CSS file per section in `styles/landing/<section>.css`, imported in order by `styles/landing/index.css`.
- Read before writing code: `docs/DESIGN.md` (all), `app/tokens.css`, `components/ui/` (Button, Card, Icon, MoneyText, PhoneFrame, SplitHead), and any section already built.

## Hard rules

1. **Icons:** Hugeicons only, through `components/ui/Icon.tsx`. Check a name exists before using it: `node -e "console.log(!!require('@hugeicons/core-free-icons').NameIcon)"`. Never Lucide, never emoji.
2. **Fonts:** Satoshi (text) and JetBrains Mono (money, codes, labels) are already loaded. Never Inter. Never add a font.
3. **Colours:** only tokens from `app/tokens.css`. No new hex values.
4. **Less text.** A tile is one short title and ONE line under it. No paragraphs, no bullet lists in copy.
5. **Real UI, not illustration.** Art shows real Kobo screens and cards inside `PhoneFrame` or as floating white cards with `--ui-shadow`, radius 14–18px. Cards may run off the tile edge (cropped). No abstract shapes, clip-art, drawn people, stock photos or decorative gradients.
6. **Static** unless the brief says otherwise. Buttons keep their normal press.
7. **Copy (humanizer):** use the exact copy in the brief. No em or en dashes, no "not X but Y", no unlock/seamless/empower/elevate, no triads for rhythm, no exclamation marks except inside mock UI text.
8. **Class names** start with the section's prefix (see `prompts/README.md`). Never reuse another section's classes. Shared components keep their own classes.
9. **Money** in mock UI uses `MoneyText` and realistic campus amounts (₦300 to ₦5,000). Names in mock UI: Tolu, Mama Tolu, Seun, SUB Printing, Moremi Buttery.
10. **Responsive:** perfect at 1440, 1024, 768, 390 and 360px. No sideways scroll.
11. **Accessible:** section has `aria-labelledby` pointing at its title; decorative art has `aria-hidden="true"`; buttons are real buttons or links.
12. **Don't touch other sections.** If you need a shared component changed, say so in the PR.

## The brand band

The brand band is Kobo's one signature image, used only in the hero, the CTA and wide feature tiles:

```css
background:
  radial-gradient(circle at 1px 1px, rgb(242 182 50 / .22) 1px, transparent 1.5px) 0 0 / 22px 22px,
  linear-gradient(180deg, var(--green-700), var(--green-600));
```

A soft gold dot grid on deep green, like coins on a counter. Text on it is white and large only. Small text never sits on the band.

## Section shell

```tsx
<section className="<prefix>-section" id="<anchor>" aria-labelledby="<prefix>-title">
  <SplitHead label="…" title={<>Line one<br />line two.</>} sub="…" id="<prefix>-title" />
  …
</section>
```
