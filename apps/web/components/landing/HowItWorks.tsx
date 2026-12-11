import {
  AirplaneModeIcon,
  BankIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { Qr } from "@/components/ui/Qr";
import { Parallax } from "@/components/ui/Parallax";
import { Phone } from "./Phone";
import { Win } from "./Win";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import ShinyText from "@/components/reactbits/ShinyText";

/* step 1: load offline money on the phone */
function PhoneLoad() {
  return (
    <Phone>
      <p className="qi-kicker">Offline money</p>
      <h4 className="qi-q">Load money for when there&apos;s no data</h4>
      <div className="lo-card">
        <span className="lo-label">Amount</span>
        <span className="lo-amt ui-money">₦2,000</span>
        <div className="lo-track">
          <span style={{ width: "40%" }} />
          <i style={{ left: "40%" }} />
        </div>
        <div className="lo-chips">
          <span>₦500</span>
          <span>₦1,000</span>
          <span className="on">₦2,000</span>
          <span>₦5,000</span>
        </div>
      </div>
      <ul className="qi-options">
        <li>
          <span className="qi-letter">
            <Icon icon={BankIcon} size={16} />
          </span>
          <span>
            From wallet <b className="ui-money">₦14,500</b>
          </span>
        </li>
        <li className="picked">
          <span className="qi-letter">
            <Icon icon={Clock01Icon} size={16} />
          </span>
          <span>Lasts 3 days</span>
          <span className="qi-check">
            <Icon icon={Tick02Icon} size={16} strokeWidth={2.6} />
          </span>
        </li>
      </ul>
      <div className="qi-footer">
        <span className="qi-hint">
          <Icon icon={AirplaneModeIcon} size={16} /> Works in airplane mode
        </span>
        <span className="qi-cta">Load ₦2,000</span>
      </div>
    </Phone>
  );
}

/* step 2: the vendor's code on the counter */
function VendorShot() {
  return (
    <Win url="kobo.app/vendor" className="win-vendor">
      <p className="stage-kicker">Moremi Buttery</p>
      <h4 className="ws-title">Scan to pay Mama Tolu</h4>
      <div className="vd-row">
        <div className="vd-qr">
          <Qr />
        </div>
        <div className="vd-side">
          <span className="vd-label">Bread and egg</span>
          <span className="vd-amt ui-money">₦800</span>
          <span className="ui-pill ui-pill--green">Works offline</span>
        </div>
      </div>
    </Win>
  );
}

/* step 3: the payment shown and checked */
function PaidShot() {
  return (
    <>
      <Win url="kobo.app/pay" className="win-pay">
        <div className="ide-head">
          <span className="file">Payment #2</span>
          <span className="ui-pill ui-pill--gold">Waiting to sync</span>
        </div>
        <div className="pc-code">
          <Qr />
        </div>
        <p className="pc-note">Show this to the vendor</p>
      </Win>
      <div className="toast" role="presentation">
        <span className="toast-icon">
          <Icon icon={CheckmarkCircle02Icon} size={20} />
        </span>
        <span className="toast-text">
          <b>Paid ₦800</b>
          <small>from Tolu · checked offline</small>
        </span>
        <span className="toast-stats">
          <span className="ts xp">0.4s</span>
        </span>
      </div>
    </>
  );
}

const STEPS = [
  {
    n: "01",
    title: "Load offline money",
    text: "Move up to ₦5,000 onto your phone before you go.",
    art: <PhoneLoad />,
    cls: "shot-phone",
  },
  {
    n: "02",
    title: "Scan the vendor's code",
    text: "Point your camera at the code on the counter.",
    art: <VendorShot />,
    cls: "shot-lesson",
  },
  {
    n: "03",
    title: "Show your screen",
    text: "Their phone checks it in a second, with no data.",
    art: <PaidShot />,
    cls: "shot-editor",
  },
];

export function HowItWorks() {
  return (
    <section className="section how-section" id="how" aria-labelledby="how-title">
      <header className="center-head">
        <span className="eyebrow">
          <ShinyText
            text="How it works"
            color="var(--green-600)"
            shineColor="var(--mint)"
            speed={2.6}
          />
        </span>
        <h2 id="how-title" className="split-title">
          Three steps to
          <br />
          your first payment.
        </h2>
      </header>

      <AnimatedContent distance={70} duration={0.9} blur={4}>
        <ol className="steps-grid">
          {STEPS.map((s, i) => (
            <li key={s.n} className="step">
              <div className={`step-tile ui-band ${s.cls}`} aria-hidden="true">
                <Parallax speed={18 + i * 8} className="step-move">
                  {s.art}
                </Parallax>
              </div>
              <span className="step-n">{s.n}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </AnimatedContent>
    </section>
  );
}
