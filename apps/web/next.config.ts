import withSerwistInit from "@serwist/next";
import type { NextConfig } from "next";

// Serwist's Next plugin hooks into webpack, so production builds run `next build --webpack`.
// It's off in development so `next dev` (Turbopack) never serves a stale cached app.
const withSerwist = withSerwistInit({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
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
