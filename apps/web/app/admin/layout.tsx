"use client";
// Admin shell (SCREENS.md S20 to S22): static and client-only like the wallet. The gate here is
// only for the screen; every admin route checks the role on the server (SEC-5).
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { useSession } from "../../lib/session";
import "../app/wallet.css";
import "./admin.css";

const NAV = [
  { href: "/admin/fraud", label: "Fraud cases" },
  { href: "/admin/ledger", label: "Ledger check" },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const session = useSession();
  const path = usePathname();

  if (session.status === "loading") {
    return (
      <main className="adm-page" aria-busy="true">
        <Skeleton height={28} width="30%" />
        <Skeleton height={160} />
      </main>
    );
  }
  if (session.status === "signed_out" || session.user.role !== "admin") {
    return (
      <main className="adm-page">
        <Card className="adm-denied">
          <h1 className="adm-h1">You don&apos;t have access to this page.</h1>
          {session.status === "signed_out" ? (
            <p>
              <Link className="adm-link" href="/app/login">
                Log in
              </Link>{" "}
              with an admin account.
            </p>
          ) : (
            <p>
              <Link className="adm-link" href="/app">
                Back to your wallet
              </Link>
            </p>
          )}
        </Card>
      </main>
    );
  }

  return (
    <div className="adm-shell">
      <header className="adm-bar">
        <span className="adm-brand">Kobo admin</span>
        <nav className="adm-nav" aria-label="Admin">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="adm-nav-link"
              aria-current={path?.startsWith(item.href) ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <span className="adm-who">{session.user.name}</span>
      </header>
      {children}
    </div>
  );
}
