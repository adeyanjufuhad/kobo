# Landing page section briefs

This is how Lumo built its landing page, and how we build Kobo's: **one brief per section**, written before any code, handed as-is to whoever builds it (a teammate or a coding agent). Each brief fixes the copy, the layout, the exact UI to draw inside the art, the files to touch and the class prefix. The builder doesn't redesign; they build what the brief says.

Build them in this order. Each is a separate PR so they never clash.

**Update, 10 December 2026:** the live page ([kobo-vert.vercel.app](https://kobo-vert.vercel.app)) was built ahead of these briefs and is what ships. This table describes it. The briefs below are kept as the source of the copy rules and as specs for sections we may add later; where a brief and the live page differ, the live page wins.

| # | Section | Component | Anchor | Class prefixes | Brief |
|---|---|---|---|---|---|
| 1 | Header | `Header.tsx` | | `nav-`, `sheet-`, `wordmark-` | [01](01-hero.md) |
| 2 | Hero | `Hero.tsx`, `SafariWindow.tsx`, `HomeScreen.tsx` | `#top` | `hero-`, `sc-`, `sky-`, `shot-`, `safari-`, `hs-` | [01](01-hero.md) |
| 3 | Meet Kobo | `MeetKobo.tsx` | | `ps-`, `notif-` | none |
| 4 | How it works | `HowItWorks.tsx`, `Win.tsx` | `#how` | `how-`, `qi-`, `win-`, `vd-`, `toast-` | [02](02-how-it-works.md) |
| 5 | Features bento | `Features.tsx` | `#features` | `ft-`, `spotlight-` | [03](03-features.md) |
| 6 | Pricing | `Pricing.tsx` | | `pr-` | none |
| 7 | FAQ | `Faq.tsx` | `#faq` | `faq-` | [06](06-faq.md) |
| 8 | Footer (with the final CTA) | `Footer.tsx`, `FooterScene.tsx` | | `kf-` | [07](07-cta-footer.md) |

Shared landing layout classes use `lo-`, `split-`, `chip-` and `center-` (`styles/landing/sections.css`). Not built in this version: [04 For vendors](04-vendors.md) and [05 Safe by design](05-safety.md).

Page order (never change it without updating this table): Header, Hero, Meet Kobo, How it works, Features, Pricing, FAQ, Footer.

The owner of the landing page is Fuhad ([TASK-04](../fuhad/TASK-04-landing-page.md)).
