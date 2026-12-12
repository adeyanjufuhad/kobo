import type { Metadata } from "next";
import { Cheat } from "./Cheat";

// DEMO.md §4: the staged double spend. This file is a page only in builds made with
// NEXT_PUBLIC_DEMO=1 (see pageExtensions in next.config.ts); everywhere else /dev/cheat is a 404.
export const metadata: Metadata = {
  title: "Demo tool: double spend",
  robots: { index: false, follow: false },
};

export default function CheatPage() {
  return <Cheat />;
}
