import { execSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import withSerwistInit from "@serwist/next";
import type { NextConfig } from "next";

// The build's short git sha, shown in Settings (TASK-05 §3.5). CLI deploys upload no .git, so
// they pass NEXT_PUBLIC_BUILD_SHA; Vercel git builds set VERCEL_GIT_COMMIT_SHA.
function gitSha(): string {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "";
  }
}
const buildSha =
  (process.env.NEXT_PUBLIC_BUILD_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA ?? gitSha()).slice(
    0,
    7,
  ) || "dev";

// Every static page under app/app (the wallet) plus the landing, precached so they open offline.
function walletPages(dir = join(process.cwd(), "app", "app")): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walletPages(path);
    if (entry.name !== "page.tsx") return [];
    const route = relative(join(process.cwd(), "app"), dir).split(sep).join("/");
    return [`/${route}`];
  });
}
const revision = `${buildSha}-${randomUUID().slice(0, 8)}`;

// Files in public/ (coins, icons, logo, dither textures) plus the metadata routes. Serwist's own
// public glob didn't pick these up, and the wallet shows them offline. Hashed, so an unchanged
// image isn't downloaded again after a deploy.
function publicFiles(dir = join(process.cwd(), "public")): { url: string; revision: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return publicFiles(path);
    if (/^(sw|swe-worker).*\.js(\.map)?$/.test(entry.name)) return [];
    const url = `/${relative(join(process.cwd(), "public"), path).split(sep).join("/")}`;
    const hash = createHash("md5").update(readFileSync(path)).digest("hex").slice(0, 12);
    return [{ url, revision: hash }];
  });
}
const metadataFiles = ["/manifest.webmanifest", "/icon.png", "/apple-icon.png"];

// The demo-only double-spend tool (DEMO.md §4) is app/dev/cheat/page.demo.tsx: it is a page
// only when NEXT_PUBLIC_DEMO=1, so other builds don't contain its code at all.
const demo = process.env.NEXT_PUBLIC_DEMO === "1";

// Serwist's Next plugin hooks into webpack, so production builds run `next build --webpack`.
// It's off in development so `next dev` (Turbopack) never serves a stale cached app.
// reloadOnOnline is off: a reload when the signal comes back would wipe a QR mid-payment.
const withSerwist = withSerwistInit({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
  reloadOnOnline: false,
  additionalPrecacheEntries: [
    ...["/", ...walletPages(), ...metadataFiles].map((url) => ({ url, revision })),
    ...publicFiles(),
  ],
});

// SECURITY.md §6. Next.js inlines its hydration scripts, so production needs
// 'unsafe-inline' for scripts and development also needs 'unsafe-eval' for fast refresh.
const isDev = process.env.NODE_ENV === "development";
const csp = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  transpilePackages: ["@kobo/engine", "@kobo/shared"],
  env: { NEXT_PUBLIC_BUILD_SHA: buildSha },
  pageExtensions: demo ? ["demo.tsx", "tsx", "ts"] : ["tsx", "ts"],
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.API_URL ?? "http://localhost:8787"}/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(self)" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
