"use client";
/* eslint-disable @next/next/no-img-element -- plain <img> so the logo is precached and works offline */
import {
  Clock01Icon,
  Home01Icon,
  MoneyReceive01Icon,
  QrCodeIcon,
  Settings01Icon,
} from "@hugeicons/core-free-icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { OfflinePill } from "../ui/OfflinePill";
import { TabPill } from "./TabPill";
import { useWallet } from "./WalletProvider";

/** The Kobo logo on its own. */
export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="w-brand" aria-label={href === "/" ? "Kobo" : "Kobo home"}>
      <img src="/brand/kobo-logo.png" alt="" width={32} height={32} />
    </Link>
  );
}

/** Top of every wallet screen: the logo, the offline pill and the avatar. Tabs float in TabPill. */
export function AppHeader() {
  const { user, readyKobo } = useWallet();
  const path = (usePathname() ?? "/app").replace(/\/$/, "");
  const vendor = user.role === "vendor";
  const tabs = [
    { href: "/app", label: "Home", icon: Home01Icon, on: path === "/app" },
    vendor
      ? {
          href: "/app/receive",
          label: "Receive",
          icon: MoneyReceive01Icon,
          on: path.startsWith("/app/receive"),
        }
      : { href: "/app/pay/scan", label: "Pay", icon: QrCodeIcon, on: path.startsWith("/app/pay") },
    { href: "/app/history", label: "Activity", icon: Clock01Icon, on: path === "/app/history" },
    {
      href: "/app/settings",
      label: "Settings",
      icon: Settings01Icon,
      on: path === "/app/settings" || path === "/app/telegram",
    },
  ];
  const initial = (vendor ? (user.businessName ?? user.name) : user.name)
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <header className="w-bar">
      <Brand href="/app" />
      <TabPill tabs={tabs} />
      <span className="w-bar-right">
        <OfflinePill readyKobo={readyKobo} />
        <Link href="/app/settings" className="w-avatar" aria-label="Your account">
          {initial || "K"}
        </Link>
      </span>
    </header>
  );
}
