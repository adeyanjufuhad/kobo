# TASK-04: Landing page

**Owner:** Fuhad · **Branch:** one per section, `fuhad/task-04-<section>` (e.g. `fuhad/task-04-hero`) · **PR title:** `TASK-04: Landing, <section>`
**Size:** L (1 day across 7 small PRs) · **Starts after:** Fuhad TASK-01 · **Runs in parallel with:** everything (touches only landing files)

## Decision, 10 December 2026

The landing at [kobo-vert.vercel.app](https://kobo-vert.vercel.app) was built ahead of the briefs on `fuhad/task-04-landing`, before the monorepo existed. It ships as it is: it's ported into `apps/web` in **one PR** from `fuhad/task-04-landing-port`. Where this file differs, the live page wins:

- Sections: Header, Hero, Meet Kobo, How it works, Features, Pricing, FAQ, Footer (see [prompts/README.md](../prompts/README.md)). For vendors and Safe by design aren't built in this version.
- Files: `components/landing/*.tsx`, `components/reactbits/*`, `styles/base.css`, `styles/ui.css` and `styles/landing/*.css`, with the same ownership as the table in §1.
- Motion uses `gsap` and `motion` (DESIGN.md §7). Fonts add Instrument Serif italic for one footer line (UI-2).

The tests, Lighthouse targets and checks in §6 still apply.

## 0. Read this first

1. [DESIGN.md](../DESIGN.md), all of it, especially §1 (what we took from Lumo) and §2 (tokens).
2. [prompts/README.md](../prompts/README.md) and [prompts/00-shared-rules.md](../prompts/00-shared-rules.md).
3. The brief for the section you're building: [01](../prompts/01-hero.md) · [02](../prompts/02-how-it-works.md) · [03](../prompts/03-features.md) · [04](../prompts/04-vendors.md) · [05](../prompts/05-safety.md) · [06](../prompts/06-faq.md) · [07](../prompts/07-cta-footer.md).
4. RULES.md UI-1 to UI-12 and TEXT-1 to TEXT-4.

## The idea in one paragraph

The page at `/` is what judges and students see first; in ten seconds it has to say "you can pay at the buttery with no network". We build it the way Lumo built theirs: each section has a written brief that fixes the copy, layout, art and class prefix, and the builder follows the brief instead of improvising. Illustrations are real Kobo UI inside phone frames, never clip-art. One brand band, one primary button per view, raised ledges only on things you can press.

## 1. Files you own (and the only files you change)

| Path | What |
|---|---|
| `apps/web/app/page.tsx` | Server Component, static; composes sections in the order of prompts/README.md |
| `apps/web/app/layout.tsx` | fonts (`next/font/local`: Satoshi 400/500/700/900, JetBrains Mono 500/700) and `metadata` (title, description, Open Graph, theme colour) |
| `apps/web/app/fonts/*` | font files (licensed for web; Satoshi from Fontshare) |
| `apps/web/app/opengraph-image.png` | 1200×630 share image |
| `apps/web/app/landing.css` | shared landing rules (shell, split head, bento grid, brand band) |
| `apps/web/components/landing/<Section>/` | one folder per section: `Section.tsx`, `section.css` (prefixed classes), small art components |
| `apps/web/components/ui/PhoneFrame.tsx`, `SplitHead.tsx`, `Tile.tsx` | only if TASK-03 hasn't made them yet; coordinate so they aren't made twice |

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c fuhad/task-04-hero      # then -how, -features, -vendors, -safety, -faq, -cta
```

## 3. Order of work

Build and merge in this order, one PR each:

| # | Section | Brief | Check before PR |
|---|---|---|---|
| 1 | Header + Hero | 01 | Two airplane-mode phones render at 360px without overlap |
| 2 | How it works | 02 | Three steps read top-to-bottom on phones, left-to-right on desktop |
| 3 | Features bento | 03 | 7 tiles; 12 → 2 → 1 columns at the breakpoints in DESIGN.md §6 |
| 4 | For vendors | 04 | `Start receiving` goes to `/app/register?role=vendor` |
| 5 | Safe by design | 05 | Copy passes the humanizer checks |
| 6 | FAQ | 06 | `<details>`/`<summary>`, keyboard works, one open at a time is fine |
| 7 | CTA + Footer | 07 | Brand band only here and in the hero (UI rules) |

Inside each section: write the markup exactly as the brief, then the CSS with the section prefix (UI-11), then check at 360, 768 and 1280px.

## 4. How to use the briefs with a coding agent

Give the agent, in this order: RULES.md, DESIGN.md, `00-shared-rules.md`, then the one section brief, then "build only this section in the files listed". Review the result against the brief line by line. If the agent drifts (new colours, Inter, Lucide, emoji, gradient blobs), reject and point at the rule. Design-review skills (a frontend taste review or web-interface-guidelines check) are useful as a second pass; DESIGN.md wins where they disagree.

## 5. Copy pass

Before each PR, run every visible string through the humanizer checks in DESIGN.md §8: no dashes, no hype words, no "not X but Y", no rhythm triads, no filler. Words from TEXT-2 only.

## 6. Tests and checks

- `landing.test.tsx`: renders the page; exactly one `h1`; every section anchor exists (`#how`, `#features`, `#vendors`, `#safety`, `#faq`, `#get`); every image has `alt`.
- Lighthouse (mobile, production build): Performance ≥ 90, Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95. Paste the scores in the last PR.
- `prefers-reduced-motion`: the coin shimmer and QR hand-off stop.

## Done means

- [x] The live landing ported into the monorepo in one PR (see the decision above)
- [x] Lighthouse scores above, pasted in the final PR. PageSpeed mobile on kobo-vert.vercel.app after #5 (11 Dec): Performance 91, Accessibility 100, Best Practices 100, SEO 100 (FCP 1.1 s, LCP 3.2 s, TBT 90 ms, CLS 0, SI 3.8 s). It was 67 after the port. Desktop scores 59 (TBT 3.4 s); not a TASK-04 target, worth a look.
- [x] Looks right at 360px, 768px and 1280px (screenshots in each PR; [docs/screens](../screens/))
- [x] Loads offline after the first visit (after TASK-05's precache): `/` is precached and served network-first with a 3 s timeout; `apps/web/e2e/offline-shell.spec.ts` opens it from the service worker with the server gone (#9)
- [ ] Sharing the link in WhatsApp shows the image and title (1200×630 `opengraph-image` and the Open Graph and Twitter tags are in place; check in WhatsApp after deploy)
- [x] No font other than Satoshi/JetBrains Mono (plus the agreed Instrument Serif line), no icon other than Hugeicons, no hard-coded colours (exceptions listed in DESIGN.md §2)
- [x] `pnpm check` green; README status + CHANGELOG updated

## Don't

- Don't add an animation library beyond `gsap` and `motion`, which the live page already uses.
- Don't invent numbers ("10,000 students") on the page. Use only what's true.
- Don't change a brief while building; change the brief in its own commit first if it's wrong.
