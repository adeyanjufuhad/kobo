"use client";
// The floating frosted-glass tab bar. The green "liquid glass" bubble sits on the current tab;
// drag it sideways across the bar and let go on a tab to open it. Taps work as normal links.
import type { IconSvgElement } from "@hugeicons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { Icon } from "../ui/Icon";

export interface Tab {
  href: string;
  label: string;
  icon: IconSvgElement;
  on: boolean;
}

const THRESHOLD = 6;

export function TabPill({ tabs }: { tabs: Tab[] }) {
  const router = useRouter();
  const nav = useRef<HTMLElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const links = useRef<(HTMLAnchorElement | null)[]>([]);
  const drag = useRef<{ id: number; x: number; left: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);

  const active = tabs.findIndex((t) => t.on);
  // A tab picked by dragging shows at once, before the route changes.
  const [picked, setPicked] = useState<{ index: number; from: number } | null>(null);
  const shown = picked && picked.from === active ? picked.index : active;

  const place = useCallback((left: number, width: number, visible: boolean) => {
    const b = bubble.current;
    if (!b) return;
    b.style.transform = `translateX(${left}px) scale(var(--bubble-scale, 1))`;
    b.style.width = `${width}px`;
    b.style.opacity = visible ? "1" : "0";
  }, []);

  const placeOn = useCallback(
    (index: number) => {
      const el = links.current[Math.max(0, index)];
      if (el) place(el.offsetLeft, el.offsetWidth, index >= 0);
    },
    [place],
  );

  useLayoutEffect(() => {
    if (!drag.current?.moved) placeOn(shown);
  }, [shown, placeOn]);

  useEffect(() => {
    const onResize = () => placeOn(shown);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [shown, placeOn]);

  /** The tab whose centre is nearest to x (relative to the bar). */
  const nearest = (x: number): number => {
    let best = 0;
    let bestDist = Infinity;
    links.current.forEach((el, i) => {
      if (!el) return;
      const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - x);
      if (d < bestDist) {
        best = i;
        bestDist = d;
      }
    });
    return best;
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !nav.current) return;
    const barLeft = nav.current.getBoundingClientRect().left;
    const start = shown >= 0 ? shown : nearest(e.clientX - barLeft);
    const el = links.current[start];
    if (!el) return;
    drag.current = { id: e.pointerId, x: e.clientX, left: el.offsetLeft, moved: false };
  };

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    const bar = nav.current;
    if (!d || e.pointerId !== d.id || !bar) return;
    const dx = e.clientX - d.x;
    if (!d.moved) {
      if (Math.abs(dx) < THRESHOLD) return;
      d.moved = true;
      bar.setPointerCapture(d.id);
      bar.classList.add("is-dragging");
    }
    const first = links.current[0];
    const last = links.current[links.current.length - 1];
    if (!first || !last) return;
    const width = first.offsetWidth;
    const left = Math.min(last.offsetLeft, Math.max(first.offsetLeft, d.left + dx));
    place(left, width, true);
    const near = nearest(left + width / 2);
    links.current.forEach((el, i) => el?.classList.toggle("is-near", i === near));
  };

  const onPointerUp = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    if (!d.moved) return;
    const bar = nav.current;
    bar?.classList.remove("is-dragging");
    links.current.forEach((el) => el?.classList.remove("is-near"));
    // The release after a drag isn't a tap on whatever is under the finger.
    swallowClick.current = true;
    setTimeout(() => (swallowClick.current = false), 0);

    const b = bubble.current;
    const centre = b
      ? b.offsetLeft + new DOMMatrix(getComputedStyle(b).transform).m41 + b.offsetWidth / 2
      : 0;
    const target = nearest(centre);
    placeOn(target);
    setPicked({ index: target, from: active });
    if (target !== active) router.push(tabs[target]!.href);
  };

  return (
    <nav
      ref={nav}
      className="w-tabs"
      aria-label="Main"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={(e) => {
        if (swallowClick.current) {
          e.preventDefault();
          e.stopPropagation();
          swallowClick.current = false;
        }
      }}
    >
      <span ref={bubble} className="w-tab-bubble" aria-hidden="true" />
      {tabs.map((t, i) => (
        <Link
          key={t.href}
          ref={(el) => {
            links.current[i] = el;
          }}
          href={t.href}
          className={`w-tab ${i === shown ? "on" : ""}`}
          aria-current={t.on ? "page" : undefined}
          draggable={false}
          onClick={() => setPicked({ index: i, from: active })}
        >
          <Icon icon={t.icon} size={17} />
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
