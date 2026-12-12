/// <reference lib="webworker" />
// Kobo's service worker (Serwist). The wallet must open and pay in airplane mode (TASK-05 §3).
//
// - Precache: the build output, fonts, icons, plus "/" and every /app page (next.config.ts
//   adds those pages with this build's revision).
// - Navigations: /app/** cache-first from the precache (the pages are static), "/" network-first
//   with a 3 s timeout; anything that can't be served falls back to the cached /app shell.
// - WEB-4: nothing under /api/* is ever cached. The NetworkOnly route is first, so it wins.
// - Updates: a new worker waits until the page asks it to take over (UpdateToast sends
//   SKIP_WAITING), so the app never reloads by surprise while a QR is on screen.
import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, RouteHandlerCallbackOptions, SerwistGlobalConfig } from "serwist";
import { NetworkFirst, NetworkOnly, Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const APP_SHELL = "/app";

/** /app/** pages: the precached copy (query string ignored, e.g. /app/pay/confirm?r=…), else the network, else the shell. */
async function appPage({ request, url }: RouteHandlerCallbackOptions): Promise<Response> {
  const path = url.pathname.replace(/\/$/, "") || APP_SHELL;
  const cached = await serwist.matchPrecache(path);
  if (cached) return cached;
  try {
    return await fetch(request);
  } catch {
    return (await serwist.matchPrecache(APP_SHELL)) ?? Response.error();
  }
}

const landing = new NetworkFirst({ cacheName: "pages-landing", networkTimeoutSeconds: 3 });

/** "/": try the network for 3 s, then the precached copy. */
async function landingPage(options: RouteHandlerCallbackOptions): Promise<Response> {
  try {
    const response = await landing.handle(options);
    if (response.ok) return response;
  } catch {
    // offline or too slow: fall through to the precache
  }
  return (await serwist.matchPrecache("/")) ?? Response.error();
}

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: { cleanupOutdatedCaches: true },
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/api/"),
      handler: new NetworkOnly(),
    },
    {
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin &&
        request.mode === "navigate" &&
        (url.pathname === APP_SHELL || url.pathname.startsWith(`${APP_SHELL}/`)),
      handler: appPage,
    },
    {
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin && request.mode === "navigate" && url.pathname === "/",
      handler: landingPage,
    },
    ...defaultCache,
  ],
});

serwist.addEventListeners();
