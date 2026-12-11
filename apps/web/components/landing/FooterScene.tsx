"use client";

import { useEffect, useRef } from "react";
import { readToken, tokenRgb } from "@/lib/css-color";

/*
 * The footer's hills: five ridges drawn into a small pixel buffer and ordered-dithered
 * (Bayer 8x8) onto Kobo's greens, then scaled up crisp. `progress` (0..1, how far the
 * footer has come into view) lifts each ridge by a different amount, so they part like
 * parallax layers. Gold specks drift up out of the valley. Pauses offscreen; one still
 * frame under reduced motion.
 */

// Light to dark, read from app/tokens.css when the scene starts (canvas can't use var()).
const PALETTE_TOKENS = [
  "--paper",
  "--green-75",
  "--green-100",
  "--sky-5",
  "--sky-4",
  "--sky-3",
  "--sky-2",
  "--sky-1",
  "--green-500",
  "--green-600",
  "--green-700",
  "--green-800",
  "--green-900",
  "--green-950",
];
const LAST = PALETTE_TOKENS.length - 1;

const BAYER = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28,
  52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7,
  39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
].map((n) => n / 64);

/* back to front: where the ridge rests (share of height), how much it lifts, wave shape, tone */
const RIDGES = [
  { rest: 0.5, lift: 0.22, amp: 0.07, f1: 1.7, f2: 4.3, ph: 0.4, speed: 0.05, tone: 2.2 },
  { rest: 0.58, lift: 0.3, amp: 0.06, f1: 2.3, f2: 5.1, ph: 2.1, speed: 0.07, tone: 3.6 },
  { rest: 0.67, lift: 0.38, amp: 0.055, f1: 1.4, f2: 6.2, ph: 4.0, speed: 0.09, tone: 5.2 },
  { rest: 0.77, lift: 0.48, amp: 0.05, f1: 2.9, f2: 3.7, ph: 1.2, speed: 0.11, tone: 7 },
  { rest: 0.88, lift: 0.6, amp: 0.045, f1: 1.9, f2: 7.4, ph: 3.3, speed: 0.13, tone: 9 },
];

const CELL = 3; // css px per dither cell

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function FooterScene({ progressRef }: { progressRef: { current: number } }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const PALETTE = PALETTE_TOKENS.map(tokenRgb);
    const gold = readToken("--gold-500");
    const goldDim = readToken("--gold-700");

    let w = 0,
      h = 0,
      img: ImageData | null = null,
      ridgeY: Float32Array[] = [];
    const rand = mulberry(7);
    const specks = Array.from({ length: 26 }, () => ({
      x: rand(),
      y: rand(),
      v: 0.02 + rand() * 0.04,
      s: rand(),
    }));

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      w = Math.max(1, Math.round(r.width / CELL));
      h = Math.max(1, Math.round(r.height / CELL));
      canvas.width = w;
      canvas.height = h;
      img = ctx.createImageData(w, h);
      ridgeY = RIDGES.map(() => new Float32Array(w));
    };

    const draw = (t: number) => {
      if (!img) return;
      const k = reduce ? 1 : progressRef.current;
      const aspect = w / h;
      for (let i = 0; i < RIDGES.length; i++) {
        const R = RIDGES[i]!,
          row = ridgeY[i]!;
        const base = R.rest + (1 - k) * R.lift;
        for (let x = 0; x < w; x++) {
          const u = (x / w) * aspect;
          const wave =
            Math.sin(u * R.f1 + R.ph + t * R.speed) * 0.65 +
            Math.sin(u * R.f2 + R.ph * 2 - t * R.speed * 0.6) * 0.35;
          row[x] = (base - R.amp * (0.6 + wave)) * h;
        }
      }
      const d = img.data;
      for (let y = 0; y < h; y++) {
        const fy = y / h;
        const floor = fy * fy * fy * LAST * 1.3; // the bottom always reaches the footer's ground
        for (let x = 0; x < w; x++) {
          let v = 0;
          for (let i = RIDGES.length - 1; i >= 0; i--) {
            const top = ridgeY[i]![x]!;
            if (y >= top) {
              // darker the deeper into the hill, misty right at its crest
              v = RIDGES[i]!.tone + ((y - top) / h) * 7 - Math.max(0, 1 - (y - top) / 6) * 0.9;
              break;
            }
          }
          if (v === 0) v = Math.max(0, fy - 0.42) * 2.4; // haze over the far hills
          v = Math.min(LAST, Math.max(v, floor));
          const idx = Math.min(LAST, Math.floor(v + BAYER[(y & 7) * 8 + (x & 7)]!));
          const c = PALETTE[idx]!,
            o = (y * w + x) * 4;
          d[o] = c[0]!;
          d[o + 1] = c[1]!;
          d[o + 2] = c[2]!;
          d[o + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      // gold specks rising out of the valley
      for (const p of specks) {
        const py = (((p.y - t * p.v * 0.4) % 1) + 1) % 1;
        const yy = Math.round(h * (0.55 + py * 0.45));
        const xx = Math.round(p.x * w + Math.sin(t * 0.5 + p.s * 6) * 3);
        const fade = Math.sin(py * Math.PI);
        ctx.fillStyle = fade > 0.55 ? gold : goldDim;
        ctx.globalAlpha = 0.35 + fade * 0.65;
        ctx.fillRect(xx, yy, p.s > 0.7 ? 2 : 1, p.s > 0.7 ? 2 : 1);
      }
      ctx.globalAlpha = 1;
    };

    resize();
    draw(0);
    if (reduce) {
      const onResize = () => {
        resize();
        draw(0);
      };
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }

    let raf = 0,
      visible = false,
      last = 0;
    const start = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 33) return; // ~30fps is plenty for drifting hills
      last = now;
      draw((now - start) / 1000);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
      cancelAnimationFrame(raf);
      if (visible) raf = requestAnimationFrame(loop);
    });
    io.observe(canvas);
    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
    return () => {
      io.disconnect();
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [progressRef]);

  return <canvas ref={canvasRef} className="kf-canvas" />;
}
