"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { ArrowRight01Icon, Cancel01Icon, Menu01Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";

const LINKS = [
  { href: "#meet", label: "Meet Kobo" },
  { href: "#how", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
];

export function Wordmark() {
  return (
    <a href="#top" className="wordmark" aria-label="Kobo home">
      <Image
        src="/brand/kobo-logo.png"
        alt=""
        width={30}
        height={30}
        className="wordmark-logo"
        priority
      />
      Kobo
    </a>
  );
}

export function Header() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <header className={`nav ${scrolled ? "is-scrolled" : ""}`}>
        <Wordmark />
        <nav className="nav-links" aria-label="Main">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="nav-link">
              {l.label}
            </a>
          ))}
        </nav>
        <div className="nav-actions">
          <a href="/app/login" className="nav-login">
            Log in
          </a>
          <a href="/app/register" className="btn btn-primary btn-arrow">
            Get Kobo <Icon icon={ArrowRight01Icon} size={16} strokeWidth={2.2} />
          </a>
          <button
            type="button"
            className="nav-menu"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Icon icon={Menu01Icon} size={20} />
          </button>
        </div>
      </header>

      {open ? (
        <div className="sheet" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="sheet-head">
            <Wordmark />
            <button
              type="button"
              className="nav-menu"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
            >
              <Icon icon={Cancel01Icon} size={20} />
            </button>
          </div>
          <nav className="sheet-links" aria-label="Menu links">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)}>
                {l.label}
              </a>
            ))}
          </nav>
          <div className="sheet-actions">
            <a href="/app/register" className="btn btn-primary">
              Get Kobo
            </a>
            <a href="/app/login" className="btn btn-ghost">
              Log in
            </a>
          </div>
        </div>
      ) : null}
    </>
  );
}
