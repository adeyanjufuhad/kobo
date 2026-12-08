# TASK-05: Offline polish, install, real phones

**For:** Fuhad · **Branch:** `fuhad/task-05-polish` · **Day:** Sun 13 · **Depends on:** TASK-03, David TASK-04

## Read first

- [DESIGN.md](../DESIGN.md) §4
- [PRODUCT.md](../PRODUCT.md) §7 (the demo)

## Goal

The demo in PRODUCT.md §7 works on two real phones in airplane mode, three times in a row.

## Steps

1. PWA manifest in `app/manifest.ts` (name, icons, theme colour, `start_url: "/app"`) and an **Install Kobo** prompt on Android; "Add to Home Screen" hint on iPhone.
2. Serwist service worker (`app/sw.ts`) precaches everything listed in DESIGN.md §4 and never caches `/api/*`. Test on a production build (`next build && next start` or the Vercel preview), not `next dev`: install, go airplane mode, kill the app, reopen, and visit every `/app` screen.
3. Camera: test scanning in bright light and under a dim buttery bulb; add a torch toggle if the device supports it.
4. QR size: make the token QR fill the screen width and raise brightness if the browser allows.
5. Run the full demo on one Android and one iPhone. Fix whatever breaks.
6. Record the backup video.

## Done when

- [ ] Installed app opens and pays in airplane mode after being killed
- [ ] A token QR scans in under 2 seconds on both test phones
- [ ] The full demo works three times in a row
- [ ] Backup video saved in the team drive
