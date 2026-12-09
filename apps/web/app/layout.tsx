import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

// Fonts: TASK-04 adds Satoshi and JetBrains Mono here with next/font/local (UI-2).

export const metadata: Metadata = {
  title: "Kobo",
  description: "Payments that don't need data.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
