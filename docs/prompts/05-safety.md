# Brief 05: Safe by design

You are building ONE section, **Safe by design**. Follow [00-shared-rules.md](00-shared-rules.md) and this brief exactly.

## Files

- `components/landing/Safety.tsx`, `styles/landing/safety.css` (prefix `safe-`). After `<Vendors />`.
- Markup: `<section className="safe-section" id="safety" aria-labelledby="safe-title">`.

## Heading (SplitHead)

- Label: `Safe by design`
- Title: `Offline,` / `and still honest.`
- Right line: `Here's what keeps your money safe when nobody is online.`

## Layout

Four flat white `Card`s in a row (desktop), gap 16px, margin-top 48px. Each: a 44px `--green-100` rounded square with a Hugeicons icon, a title (17px 700) and one line (14.5px muted). No art beyond the icon.

| Icon (verify name) | Title | Line |
|---|---|---|
| shield / security check | `Signed payments` | `A payment code can't be faked or changed.` |
| lock | `Your PIN for every payment` | `A lost phone can't spend your money.` |
| coins / wallet | `Small offline limits` | `At most ₦5,000 offline, ₦2,000 per payment.` |
| alert / search | `Copies get caught` | `Anyone who pays twice is found and paused.` |

Under the cards, centred small muted text: `Kobo is in test mode for the GDG OAU Builders Jam. Payments powered by Novac.`

## Responsive

≤ 1024px: 2×2. ≤ 560px: 1 column.

## Done when

Matches at all widths; every class starts with `safe-`; no internal words (token, signature, ledger) in copy (TEXT-3).
