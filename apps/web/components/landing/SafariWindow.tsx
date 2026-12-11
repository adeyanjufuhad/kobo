"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Add01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Copy01Icon,
  Refresh01Icon,
  Share08Icon,
  SidebarLeftIcon,
  SquareLock02Icon,
} from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";

const BASE_W = 1240; // drawn at this width, then scaled to fit (same as Lumo)
// Drawn height, fixed so the server HTML already reserves the window's space. Measuring it after
// hydration grew the hero by ~300px and shifted the page (CLS). Change it if the home screen grows.
const BASE_H = 990;

/** A macOS Safari window. Renders children as the page, scaled down as one image. */
export function SafariWindow({ url, children }: { url: string; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const fit = () => {
      if (!outer.current) return;
      setScale(Math.min(1, outer.current.clientWidth / BASE_W));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (outer.current) ro.observe(outer.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={outer} className="safari-fit" style={{ aspectRatio: `${BASE_W} / ${BASE_H}` }}>
      <div
        className="safari"
        style={{ width: BASE_W, height: BASE_H, transform: `scale(${scale})` }}
      >
        <div className="safari-bar">
          <span className="lights" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="safari-btns">
            <Icon icon={SidebarLeftIcon} size={18} />
            <Icon icon={ArrowLeft01Icon} size={18} />
            <Icon icon={ArrowRight01Icon} size={18} className="dim" />
          </span>
          <span className="address">
            <Icon icon={SquareLock02Icon} size={13} />
            <span>{url}</span>
            <Icon icon={Refresh01Icon} size={13} className="address-reload" />
          </span>
          <span className="safari-btns right">
            <Icon icon={Share08Icon} size={18} />
            <Icon icon={Add01Icon} size={18} />
            <Icon icon={Copy01Icon} size={18} />
          </span>
        </div>
        <div className="safari-page">{children}</div>
      </div>
    </div>
  );
}
