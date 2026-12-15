# TASK-05: Offline polish, install, real phones

**Owner:** Fuhad · **Branch:** `fuhad/task-05-polish` · **PR title:** `TASK-05: Offline polish and install`
**Size:** L (1 day) · **Starts after:** Fuhad TASK-03, David TASK-04 · **Runs in parallel with:** David TASK-05, Habeeb TASK-05

## 0. Read this first

1. [ARCHITECTURE.md](../ARCHITECTURE.md) §7 (Next.js offline rules) and RULES.md WEB-4.
2. [DEMO.md](../DEMO.md), all of it: this task makes that demo reliable.
3. [TESTING.md](../TESTING.md) §6 (offline e2e).
4. Serwist's current docs for `@serwist/next` (precache manifest, runtime caching, `skipWaiting`).

## The idea in one paragraph

Make the wallet behave like an installed app that survives airplane mode, a killed tab and a dim buttery: it installs to the home screen, opens with no network, every `/app` screen loads from the cache, the camera reads codes fast, and the QR is big and bright. Then prove it with an automated offline test and three full demo runs on real phones.

## 1. Files you own (and the only files you change)

| Path | What |
|---|---|
| `apps/web/app/sw.ts` | Serwist worker: precache, navigation fallback, never cache `/api/*` |
| `apps/web/next.config.ts` | Serwist options only (don't touch the rewrite or headers without telling Habeeb) |
| `apps/web/app/manifest.ts` | name "Kobo", short_name "Kobo", `start_url: "/app"`, `display: "standalone"`, theme `#0b6e4f`, background `#fbfaf6`, icons 192/512/maskable |
| `apps/web/public/icons/*` | app icons |
| `apps/web/components/wallet/InstallPrompt.tsx`, `UpdateToast.tsx` | install and update UI |
| `apps/web/components/wallet/QrScan.tsx`, `QrShow.tsx` | camera and QR tuning |
| `apps/web/e2e/offline-pay.spec.ts`, `playwright.config.ts` | offline e2e |
| `apps/web/app/dev/cheat/page.tsx` | demo-only double-spend tool (DEMO.md §4), built only when `NEXT_PUBLIC_DEMO=1` |

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c fuhad/task-05-polish
pnpm --filter web add -D @playwright/test && pnpm --filter web exec playwright install chromium
```

## 3. Service worker

1. Precache: every static route under `/app` and `/`, fonts, icons, the engine chunk. (`NEXT_PUBLIC_ISSUER_PUBLIC_KEY` is baked in at build time, so there is nothing to fetch for it.)
2. Navigation requests: network-first with 3s timeout for `/`, cache-first for `/app/**` (they're static); fallback to the cached `/app` shell.
3. `/api/*`: `NetworkOnly`, never cached (WEB-4). Add a test that greps the built `sw.js` for the `/api` rule.
4. Updates: when a new worker is waiting, show `UpdateToast` ("A new version is ready. Reload"); reload calls `skipWaiting`. Never reload by surprise mid-payment.
5. Show the build version (git short sha) in S18 Settings.

**Check:** production build → load once → DevTools offline → kill tab → reopen `/app` → every screen loads.

## 4. Install

- Android/Chrome: capture `beforeinstallprompt`, show `Install Kobo` on home after the first successful payment or load (not on first visit).
- iPhone: one-time hint "Tap Share, then Add to Home Screen" when `navigator.standalone` is false on iOS.

## 5. Camera and QR

1. QrScan: prefer `BarcodeDetector` (`formats: ["qr_code"]`), fallback zxing; scan at 8 fps; torch toggle when `track.getCapabilities().torch`; release the camera on unmount and on `visibilitychange`.
2. QrShow: QR fills the width (max 360px), quiet zone 4 modules, white card on any background; request a Screen Wake Lock while shown; hint "Turn your brightness up" once.
3. Measure on three phones (one low-end Android, one mid Android, one iPhone): time from camera open to read, in bright light and under a dim bulb. Write the table in the PR.

## 6. Offline e2e

Write `e2e/offline-pay.spec.ts` exactly as TESTING.md §6 and add `pnpm --filter web e2e`. It runs against a production build with the API on `localhost:8787` and the test database.

## 7. Demo dry runs

1. Install on two real phones from the Vercel production URL.
2. Run DEMO.md §3 end to end, three times in a row, with a timer. Fix anything that breaks (if the fix is outside your files, raise it in the group).
3. Check the staged double spend (DEMO.md §4) with `/dev/cheat`.
4. Record the 90-second backup video and put it in the team drive.

## Done means

- [ ] Installed app opens and pays in airplane mode after being killed (headless Playwright verified in `offline-shell.spec.ts` and `offline-pay.spec.ts`; real-phone install check left for manual run)
- [x] `/api/*` never cached (test passes: `apps/web/test/sw-api.test.ts`)
- [ ] Token QR read in under 2 seconds on all three test phones in bright light; timing table in the PR
- [x] `pnpm --filter web e2e` passes
- [ ] Full demo three times in a row; staged double spend works
- [ ] Backup video saved
- [x] `pnpm check` green; README status + CHANGELOG updated

## Don't

- Don't test offline behaviour on `next dev`; Serwist is off there.
- Don't ship `/dev/cheat` in a build without `NEXT_PUBLIC_DEMO=1`.
- Don't auto-reload the app while a QR is on screen.
