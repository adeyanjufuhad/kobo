import Image from "next/image";
import { CheckmarkCircle02Icon, QrCodeIcon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { Parallax } from "@/components/ui/Parallax";
import { Coin } from "@/components/ui/Coin";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import AnimatedContent from "@/components/reactbits/AnimatedContent";

/* Meet Kobo: the problem as a big quote, two solution cards under it (Lumo's "Meet Lumi"). */
export function MeetKobo() {
  return (
    <section className="section meet-section" id="meet" aria-labelledby="meet-title">
      <header className="split-head">
        <div>
          <span className="tag">Meet Kobo</span>
          <h2 id="meet-title" className="split-title">
            A wallet that works
            <br />
            when the network doesn&apos;t.
          </h2>
        </div>
        <p className="split-sub">
          Kobo keeps a little money on your phone, so the queue keeps moving.
        </p>
      </header>

      <div className="ps">
        <AnimatedContent className="ps-grid" stagger={0.14} distance={60} duration={0.9} blur={4}>
          <SpotlightCard
            theme="light"
            spotlightColor="color-mix(in srgb, var(--green-500) 20%, transparent)"
            borderGlow={0}
            className="ps-card ps-problem"
          >
            <span className="ps-pill">Problem</span>
            <figure className="ps-quote">
              <blockquote>
                At the buttery the network drops, the transfer hangs, and the whole queue waits
                while Mama Tolu asks if it has entered.
              </blockquote>
              <figcaption>
                <span className="ps-mark">
                  <Image src="/brand/kobo-logo.png" alt="" width={24} height={24} />
                </span>
                <span>
                  <b>Why we built Kobo</b>
                  <small>The Kobo team</small>
                </span>
              </figcaption>
            </figure>
          </SpotlightCard>

          <SpotlightCard
            theme="light"
            spotlightColor="color-mix(in srgb, var(--green-500) 20%, transparent)"
            borderGlow={0}
            className="ps-card"
          >
            <span className="ps-pill">Solution</span>
            <div className="ps-art sky-patch" aria-hidden="true">
              <Parallax speed={-24} className="sky-patch-coin a">
                <Coin variant={2} />
              </Parallax>
              <div className="chat">
                <p className="bubble from-me">
                  <Icon icon={QrCodeIcon} size={15} strokeWidth={2} /> Scanned Moremi Buttery
                </p>
                <div className="bubble-row">
                  <span className="kobo-avatar">
                    <Image src="/brand/kobo-logo.png" alt="" width={22} height={22} />
                  </span>
                  <p className="bubble from-kobo">
                    Pay <b className="ui-money">₦800</b> from your offline money? Your PIN keeps it
                    safe.
                  </p>
                </div>
                <div className="chat-actions">
                  <span className="chip-btn primary">Pay ₦800</span>
                  <span className="chip-btn">Cancel</span>
                  <span className="chip-btn ghost">No data needed</span>
                </div>
              </div>
            </div>
            <p className="ps-text">
              Kobo pays with <em>your camera and screen</em>. No data, <em>no signal</em>.
            </p>
            <span className="ps-hash"># Offline</span>
          </SpotlightCard>

          <SpotlightCard
            theme="light"
            spotlightColor="color-mix(in srgb, var(--green-500) 20%, transparent)"
            borderGlow={0}
            className="ps-card"
          >
            <span className="ps-pill">Solution</span>
            <div className="ps-art sky-patch" aria-hidden="true">
              <Parallax speed={-30} className="sky-patch-coin b">
                <Coin variant={4} />
              </Parallax>
              <div className="notif">
                <div className="notif-head">
                  <span className="notif-app">
                    <Image src="/brand/kobo-logo.png" alt="" width={16} height={16} />
                  </span>
                  <b>Kobo</b>
                  <span className="notif-time">now</span>
                </div>
                <p>
                  You&apos;re back online. 3 payments settled:{" "}
                  <span className="ui-money">₦1,300</span> sent to vendors.
                </p>
                <div className="notif-actions">
                  <span className="notif-btn primary">
                    <Icon icon={CheckmarkCircle02Icon} size={14} /> View
                  </span>
                  <span className="notif-btn">Later</span>
                </div>
              </div>
            </div>
            <p className="ps-text">
              Payments <em>settle on their own</em> when either phone is back online.
            </p>
            <span className="ps-hash"># Sync</span>
          </SpotlightCard>
        </AnimatedContent>
      </div>
    </section>
  );
}
