# Landing page section briefs

This is how Lumo built its landing page, and how we build Kobo's: **one brief per section**, written before any code, handed as-is to whoever builds it (a teammate or a coding agent). Each brief fixes the copy, the layout, the exact UI to draw inside the art, the files to touch and the class prefix. The builder doesn't redesign; they build what the brief says.

Build them in this order. Each is a separate PR so they never clash.

| # | Brief | Section | Anchor | Class prefix |
|---|---|---|---|---|
| 0 | [00-shared-rules.md](00-shared-rules.md) | Rules every section follows | | |
| 1 | [01-hero.md](01-hero.md) | Header + Hero | `#top` | `hdr-`, `hero-` |
| 2 | [02-how-it-works.md](02-how-it-works.md) | How it works (3 steps) | `#how` | `how-` |
| 3 | [03-features.md](03-features.md) | Features bento | `#features` | `ft-` |
| 4 | [04-vendors.md](04-vendors.md) | For vendors | `#vendors` | `ven-` |
| 5 | [05-safety.md](05-safety.md) | Safe by design | `#safety` | `safe-` |
| 6 | [06-faq.md](06-faq.md) | FAQ | `#faq` | `faq-` |
| 7 | [07-cta-footer.md](07-cta-footer.md) | Final CTA + Footer | `#get` | `cta-`, `foot-` |

Page order (never change it without updating this table): Header, Hero, How it works, Features, For vendors, Safe by design, FAQ, CTA, Footer.

The owner of the landing page is Fuhad ([TASK-04](../fuhad/TASK-04-landing-page.md)).
