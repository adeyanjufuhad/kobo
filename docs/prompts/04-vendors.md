# Brief 04: For vendors

You are building ONE section, **For vendors**. Follow [00-shared-rules.md](00-shared-rules.md) and this brief exactly.

## Files

- `components/landing/Vendors.tsx`, `styles/landing/vendors.css` (prefix `ven-`). After `<Features />`.
- Markup: `<section className="ven-section" id="vendors" aria-labelledby="ven-title">`.

## Layout

Two columns on desktop (5 / 7), gap 48px, vertically centred.

### Left: copy

- Label: `For vendors`
- Title: `Get paid when` / `the network won't.`
- Line: `No more waiting for an alert, and no more fake screenshots.`
- Three rows, each a Hugeicons icon in a 40px `--green-100` circle plus one bold short line and one muted line:
  1. `Proof on your screen` / `A big green tick the moment it's real.`
  2. `Money in your bank daily` / `Cash out any time from the app or the bot.`
  3. `0.5% per payment` / `Less than POS. Free for your customers.`
- Primary button: `Start selling with Kobo` → `/app/register?role=vendor`.

### Right: art

A large card (radius `--r-tile`, `--green-50` background, 520px tall) holding, overlapping:
- The vendor **Receive** screen in a `PhoneFrame`: amount pad with `₦1,500` typed and a primary button `Show code`.
- A floating white card (bottom-left, `--ui-shadow`): `Today · Moremi Buttery`, big `₦23,400`, `41 payments`, and a gold pill `3 waiting to sync`.
- A floating chat bubble card (top-right): bot reply in Yoruba: `O ti pa ₦23,400 lónìí.` with a small label `Kobo bot`.

## Responsive

≤ 900px: stack copy above art; art 420px tall; floating cards scale down. ≤ 390px: hide the chat bubble card.

## Done when

Matches at all widths; one primary button in the section; every class starts with `ven-`.
