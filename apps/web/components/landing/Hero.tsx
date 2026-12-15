"use client";

import { useEffect, useRef } from "react";
import { ArrowRight01Icon, PlayCircleIcon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { Coin } from "@/components/ui/Coin";
import { Parallax } from "@/components/ui/Parallax";
import Dither from "@/components/reactbits/Dither";
import RotatingText from "@/components/reactbits/RotatingText";
import BlurText from "@/components/reactbits/BlurText";
import Magnet from "@/components/reactbits/Magnet";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import { SafariWindow } from "./SafariWindow";
import { HomeScreen } from "./HomeScreen";

/* Kobo greens for the dithered sky, darkest first */
const SKY_PALETTE = ["var(--sky-deep)", "var(--sky-1)", "var(--sky-soft)"];

export function Hero() {
  // The window is a picture of the app, not a working copy: keep its contents out of tab order.
  const shot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    shot.current?.setAttribute("inert", "");
  }, []);

  return (
    <section className="hero" id="top">
      <div className="sky" aria-hidden="true">
        <div className="sky-dither">
          <Dither
            palette={SKY_PALETTE}
            colorNum={3}
            pixelSize={3}
            waveSpeed={0.035}
            waveFrequency={2.4}
            waveAmplitude={0.26}
            mouseEffect="ripple"
            mouseRadius={0.35}
          />
        </div>
        <div className="sky-fade" />
        <Parallax speed={-120} className="sky-coin sc-1">
          <Coin variant={2} className="ui-coin-float" />
        </Parallax>
        <Parallax speed={-60} className="sky-coin sc-2">
          <Coin variant={3} className="ui-coin-float" />
        </Parallax>
        <Parallax speed={-160} className="sky-coin sc-3">
          <Coin variant={4} className="ui-coin-float" />
        </Parallax>
        <Parallax speed={-90} className="sky-coin sc-4">
          <Coin variant={1} className="ui-coin-float" />
        </Parallax>
        <Parallax speed={-40} className="sky-coin sc-5">
          <Coin variant={3} className="ui-coin-float" />
        </Parallax>
      </div>

      <div className="hero-copy">
        <div className="mascot" role="img" aria-label="A gold Kobo coin">
          <Coin variant={1} className="ui-coin-float" />
        </div>
        <h1 className="hero-title">
          Pay without data.
          <span className="hero-title-line">
            Even in{" "}
            <RotatingText
              texts={["airplane mode.", "a dead zone.", "a long queue."]}
              mainClassName="hero-rotate"
              highlight
              highlightColor="transparent"
              splitLevelClassName="hero-rotate-split"
              staggerFrom="last"
              staggerDuration={0.02}
              rotationInterval={2600}
              transition={{ type: "spring", damping: 30, stiffness: 400 }}
            />
          </span>
        </h1>
        <BlurText
          text="Kobo lets you pay any vendor on campus with no network. Top up once, scan, and it settles when you're back online."
          className="hero-sub"
          animateBy="words"
          direction="bottom"
          delay={35}
          trigger="load"
        />
        <div className="hero-actions">
          <Magnet padding={60} magnetStrength={4}>
            <a className="btn btn-primary btn-lg" href="/app/register">
              Get Kobo <Icon icon={ArrowRight01Icon} size={18} strokeWidth={2} />
            </a>
          </Magnet>
          <a className="btn btn-white btn-lg" href="#how">
            <Icon icon={PlayCircleIcon} size={18} /> See how it works
          </a>
        </div>
      </div>

      <Parallax speed={-30} className="shot-move">
        <AnimatedContent
          trigger="mount"
          distance={90}
          duration={1.1}
          scale={0.94}
          blur={6}
          delay={0.25}
          className="shot-in"
        >
          <div ref={shot} className="shot" aria-hidden="true">
            <SafariWindow url="kobo.app/home">
              <HomeScreen />
            </SafariWindow>
          </div>
        </AnimatedContent>
      </Parallax>
    </section>
  );
}
