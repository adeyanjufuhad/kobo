"use client";

import Image from "next/image";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import { GithubIcon, TelegramIcon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { FooterScene } from "./FooterScene";

const BOT_URL = process.env.NEXT_PUBLIC_TELEGRAM_BOT_URL ?? "#";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Meet Kobo", href: "/#meet" },
      { label: "How it works", href: "/#how" },
      { label: "Features", href: "/#features" },
      { label: "Pricing", href: "/#pricing" },
      { label: "FAQ", href: "/#faq" },
    ],
  },
  {
    title: "App",
    links: [
      { label: "Get Kobo", href: "/app/register" },
      { label: "Log in", href: "/app/login" },
      { label: "Telegram bot", href: BOT_URL },
    ],
  },
  { title: "Team", people: ["Fuhad", "David", "Habeeb"] },
] as const;

const SOCIALS = [
  { label: "Telegram", icon: TelegramIcon, href: BOT_URL },
  { label: "GitHub", icon: GithubIcon, href: "https://github.com/adeyanjufuhad/kobo" },
];

const LINE_1 = ["Your", "first", "payment"];
const LINE_2 = ["takes", "ten", "seconds."];

/* Line-art stalks behind the columns: [x, height, lean, leaf pairs, head] in a 1100x620 box. */
const STALKS: [number, number, number, number, "puff" | "bud" | "coin"][] = [
  [70, 300, 14, 3, "puff"],
  [190, 430, -18, 4, "bud"],
  [300, 240, 10, 2, "coin"],
  [760, 360, -12, 3, "puff"],
  [880, 470, 16, 5, "bud"],
  [985, 280, -10, 2, "coin"],
  [1060, 380, 8, 3, "puff"],
];

function Stalk({
  x,
  h,
  lean,
  pairs,
  head,
  i,
}: {
  x: number;
  h: number;
  lean: number;
  pairs: number;
  head: string;
  i: number;
}) {
  const top = 620 - h,
    tx = x + lean;
  const at = (s: number) => ({ px: x + lean * s * s, py: 620 - h * s });
  const leaves = Array.from({ length: pairs }, (_, n) => {
    const s = 0.22 + (n / pairs) * 0.6;
    const { px, py } = at(s);
    const len = 46 - n * 5;
    return [
      `M${px} ${py} q ${len * 0.5} ${-len * 0.55} ${len} ${-len * 0.25} q ${-len * 0.45} ${len * 0.35} ${-len} ${len * 0.25}`,
      `M${px} ${py} q ${-len * 0.5} ${-len * 0.55} ${-len} ${-len * 0.25} q ${len * 0.45} ${len * 0.35} ${len} ${len * 0.25}`,
    ];
  }).flat();
  const headPaths =
    head === "puff"
      ? [
          `M${tx - 13} ${top} a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0`,
          ...Array.from({ length: 10 }, (_, n) => {
            const a = (n / 10) * Math.PI * 2;
            return `M${tx + Math.cos(a) * 16} ${top + Math.sin(a) * 16} L${tx + Math.cos(a) * 24} ${top + Math.sin(a) * 24}`;
          }),
        ]
      : head === "bud"
        ? [`M${tx} ${top + 6} c -10 -10 -8 -26 0 -34 c 8 8 10 24 0 34`]
        : [
            `M${tx - 14} ${top - 12} a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0`,
            `M${tx - 9} ${top - 12} a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0`,
          ];
  return (
    <g
      className="kf-stem"
      style={{ transformOrigin: `${x}px 620px`, "--sd": i * 1.3 } as CSSProperties}
    >
      <path
        pathLength={1}
        className="kf-draw"
        style={{ "--d": i * 90 } as CSSProperties}
        d={`M${x} 620 Q ${x} ${620 - h * 0.5} ${tx} ${top}`}
      />
      {[...leaves, ...headPaths].map((d, n) => (
        <path
          key={n}
          pathLength={1}
          className="kf-draw"
          style={{ "--d": 500 + i * 90 + n * 50 } as CSSProperties}
          d={d}
        />
      ))}
    </g>
  );
}

function Arrow({ className }: { className: string }) {
  return (
    <svg
      className={className}
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3.5 10.5 10.5 3.5M5 3.5h5.5V9"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Footer() {
  const root = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    io.observe(el);
    // The stems sway with SVG transforms, which re-lay out the SVG every frame: only while visible.
    const live = new IntersectionObserver(([e]) =>
      el.toggleAttribute("data-live", !!e?.isIntersecting),
    );
    live.observe(el);
    let raf = 0;
    const update = () => {
      raf = 0;
      const top = el.getBoundingClientRect().top,
        vh = window.innerHeight;
      const k = Math.min(1, Math.max(0, (vh - top) / (vh * 0.85)));
      progress.current = k;
      el.style.setProperty("--kf-k", k.toFixed(4));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      io.disconnect();
      live.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <footer
      ref={root}
      className={`kf-root${inView ? " kf-in" : ""}`}
      id="start"
      aria-labelledby="kf-title"
    >
      <div className="kf-scene" aria-hidden="true">
        <FooterScene progressRef={progress} />
      </div>

      <div className="kf-hero">
        <h2 id="kf-title" className="kf-h">
          <span className="kf-line">
            {LINE_1.map((w, n) => (
              <Fragment key={w}>
                <span className="kf-w">
                  <span className="kf-wi" style={{ "--d": n * 90 } as CSSProperties}>
                    {w}
                  </span>
                </span>{" "}
              </Fragment>
            ))}
          </span>
          <span className="kf-line">
            {LINE_2.map((w, n) => (
              <Fragment key={w}>
                <span className="kf-w kf-acc">
                  <span className="kf-wi" style={{ "--d": 320 + n * 110 } as CSSProperties}>
                    {w}
                  </span>
                </span>{" "}
              </Fragment>
            ))}
          </span>
        </h2>
        <p className="kf-sub kf-r" style={{ "--d": 650 } as CSSProperties}>
          Sign up, top up, and pay at the buttery today.
        </p>
        <div className="kf-r" style={{ "--d": 780 } as CSSProperties}>
          <a className="kf-cta" href="/app/register">
            <span>Get Kobo</span>
            <span className="kf-cta-arrow">
              <Arrow className="kf-a1" />
              <Arrow className="kf-a2" />
            </span>
          </a>
        </div>
      </div>

      <div className="kf-body">
        <svg
          className="kf-botany"
          viewBox="0 0 1100 620"
          preserveAspectRatio="xMidYMax slice"
          aria-hidden="true"
        >
          {STALKS.map(([x, h, lean, pairs, head], i) => (
            <Stalk key={x} x={x} h={h} lean={lean} pairs={pairs} head={head} i={i} />
          ))}
        </svg>

        <div className="kf-wrap">
          <div className="kf-grid">
            <div className="kf-brand">
              <Link className="kf-logo" href="/">
                <Image src="/brand/kobo-logo.png" alt="" width={34} height={34} />
                Kobo
              </Link>
              <p className="kf-tag">
                The offline campus wallet. Pay any vendor at OAU with no network, and it settles
                when you&apos;re back online.
              </p>
            </div>

            <div className="kf-cols">
              {COLUMNS.map((col) => (
                <nav key={col.title} className="kf-col" aria-label={col.title}>
                  <h3>{col.title}</h3>
                  <ul>
                    {"links" in col
                      ? col.links.map((l) => (
                          <li key={l.label}>
                            <a className="kf-link" href={l.href}>
                              {l.label}
                            </a>
                          </li>
                        ))
                      : col.people.map((p) => (
                          <li key={p}>
                            <span className="kf-link kf-person">{p}</span>
                          </li>
                        ))}
                  </ul>
                </nav>
              ))}
              <div className="kf-col">
                <h3>Follow</h3>
                <ul className="kf-social">
                  {SOCIALS.map((s) => (
                    <li key={s.label}>
                      <a
                        className="kf-icon"
                        href={s.href}
                        aria-label={`Kobo on ${s.label}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Icon icon={s.icon} size={19} />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="kf-spacer" />

          <div className="kf-bottom">
            <span className="kf-rule" aria-hidden="true" />
            <p>© 2026 Kobo. Payments powered by Novac.</p>
            <ul className="kf-legal">
              <li>Test mode. No real money.</li>
              <li>GDG OAU Builders Jam 2026</li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
