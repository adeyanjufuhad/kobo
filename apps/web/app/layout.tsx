import type { Metadata, Viewport } from "next";
import { Instrument_Serif, JetBrains_Mono } from "next/font/google";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

// UI-2: every font is self-hosted, so it passes the CSP and works offline.
// Satoshi is free from Fontshare (ITF licence); the files are in app/fonts.
const satoshi = localFont({
  src: [
    { path: "./fonts/Satoshi-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Satoshi-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Satoshi-Bold.woff2", weight: "700", style: "normal" },
    { path: "./fonts/Satoshi-Black.woff2", weight: "900", style: "normal" },
  ],
  variable: "--font-satoshi",
  display: "swap",
});
const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-jetbrains",
});
// Instrument Serif italic is only for the second line of the footer heading.
const serif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-serif",
});

export const metadata: Metadata = {
  // Absolute link for the preview image. Unset on Vercel, where Next uses the deployment's own URL.
  metadataBase: process.env.WEB_URL ? new URL(process.env.WEB_URL) : undefined,
  title: "Kobo: pay without data",
  description:
    "Kobo lets you pay any vendor on campus with no network. Top up once, scan, and it settles when you're back online.",
  openGraph: {
    title: "Kobo: pay without data",
    description: "Pay any vendor on campus with no network, even in airplane mode.",
    type: "website",
  },
  // The image itself is app/opengraph-image.tsx; Next adds it to both cards.
  twitter: { card: "summary_large_image", title: "Kobo: pay without data" },
};

export const viewport: Viewport = { themeColor: "#2c9a69" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${satoshi.variable} ${mono.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
