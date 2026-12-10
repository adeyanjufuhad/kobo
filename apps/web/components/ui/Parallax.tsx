"use client";

import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef, type ReactNode } from "react";

/**
 * Moves its children on scroll. `speed` is how far (in px) the layer travels across the
 * time it crosses the screen: positive drifts down (slower than the page), negative rises.
 * Switches off for prefers-reduced-motion.
 */
export function Parallax({
  children,
  speed = 80,
  className,
  rotate = 0,
  scaleFrom,
  "aria-hidden": ariaHidden,
}: {
  children: ReactNode;
  speed?: number;
  className?: string;
  rotate?: number;
  scaleFrom?: number;
  "aria-hidden"?: boolean | "true";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [-speed, speed]);
  const r = useTransform(scrollYProgress, [0, 1], [-rotate, rotate]);
  const s = useTransform(scrollYProgress, [0, 0.5], [scaleFrom ?? 1, 1]);
  return (
    <motion.div
      ref={ref}
      className={className}
      aria-hidden={ariaHidden}
      style={
        reduce
          ? undefined
          : {
              y,
              rotate: rotate ? r : undefined,
              scale: scaleFrom ? s : undefined,
              willChange: "transform",
            }
      }
    >
      {children}
    </motion.div>
  );
}
