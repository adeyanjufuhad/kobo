# TASK-04: Landing page

**For:** Fuhad · **Branch:** `fuhad/task-04-landing` · **Day:** Sat 12 · **Depends on:** TASK-01

## Read first

- [DESIGN.md](../DESIGN.md) §1 and §3
- [PRODUCT.md](../PRODUCT.md) §2–§4 for the words

## Goal

The page at `/` that judges and students see first. It should explain Kobo in ten seconds.

## Build

```
apps/web/src/routes/landing/
  Landing.tsx, Hero.tsx, Steps.tsx, PhonesDemo.tsx, Vendors.tsx, Safety.tsx, Footer.tsx
apps/web/public/og.png     1200×630 share image
```

## Steps

1. Sections in the order of DESIGN.md §3.
2. `PhonesDemo`: two phone outlines with an airplane icon; a QR slides from one to the other and the second shows **Paid ✓**. CSS animation only; respect `prefers-reduced-motion`.
3. **Get Kobo** goes to `/app`; **For vendors** scrolls to the vendor section.
4. Meta tags: title, description, Open Graph image.

## Done when

- [ ] Lighthouse mobile: Performance ≥ 90, Accessibility ≥ 95
- [ ] Looks right at 360px, 768px and 1280px
- [ ] Loads offline after the first visit
- [ ] Sharing the link in WhatsApp shows the image and title

## Don't

- Don't add a heavy animation library for one animation.
