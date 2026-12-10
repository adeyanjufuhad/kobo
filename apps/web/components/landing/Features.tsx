import {
  AirplaneModeIcon,
  BankIcon,
  CheckmarkCircle02Icon,
  Shield01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { Coin } from "@/components/ui/Coin";
import { Parallax } from "@/components/ui/Parallax";
import { Phone } from "./Phone";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import Counter from "@/components/reactbits/Counter";

function AirplaneArt() {
  return (
    <div className="ft-art ft-sky ui-band" aria-hidden="true">
      <Parallax speed={-26} className="ft-coin ft-coin-a">
        <Coin variant={3} />
      </Parallax>
      <Phone className="ft-phone">
        <div className="ft-air">
          <span className="ft-air-mode">
            <Icon icon={AirplaneModeIcon} size={26} strokeWidth={2} /> Airplane mode
          </span>
          <span className="ft-air-label">Offline money</span>
          <span className="ft-air-big ui-money">₦1,200</span>
          <span className="ft-air-sub">ready to spend offline</span>
          <span className="qi-cta">Pay</span>
          <div className="ft-air-row">
            <b>Mama Tolu</b>
            <span className="ui-money">₦800</span>
            <span className="ui-pill ui-pill--gold">Paid offline</span>
          </div>
          <div className="ft-air-row">
            <b>SUB Printing</b>
            <span className="ui-money">₦300</span>
            <span className="ui-pill ui-pill--green">Settled</span>
          </div>
        </div>
      </Phone>
    </div>
  );
}

function PaidArt() {
  return (
    <div className="ft-art ft-card-pad" aria-hidden="true">
      <div className="ft-ui ft-paid">
        <span className="ft-paid-tick">
          <Icon icon={Tick02Icon} size={30} strokeWidth={2.6} />
        </span>
        <span className="ft-paid-amt ui-money">₦800</span>
        <span className="ft-paid-from">from Tolu</span>
        <span className="ft-timer">0.4s</span>
      </div>
    </div>
  );
}

function OfflineMoneyArt() {
  return (
    <div className="ft-art ft-card-pad" aria-hidden="true">
      <div className="ft-ui ft-load">
        <span className="lo-label">Load offline money</span>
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
    </div>
  );
}

function PidginArt() {
  return (
    <div className="ft-art ft-card-pad" aria-hidden="true">
      <div className="ft-ui ft-chat">
        <p className="ft-me">How much I don make today?</p>
        <p className="ft-bot">
          You don make <b className="ui-money">₦14,200</b> today from 17 payments.
        </p>
        <span className="ft-cmd">/cashout</span>
      </div>
    </div>
  );
}

function CashOutArt() {
  return (
    <div className="ft-art ft-card-pad" aria-hidden="true">
      <div className="ft-ui ft-cash">
        <div className="ft-cash-bank">
          <span className="ft-cash-ic">
            <Icon icon={BankIcon} size={18} />
          </span>
          <b>GTBank ••42</b>
        </div>
        <span className="ft-cash-amt ui-money">
          <Counter value={14129} prefix="₦" locale="en-NG" fontSize="1em" />
        </span>
        <div className="ft-cash-row">
          <span className="ft-mini-btn">Cash out</span>
          <span className="ui-pill ui-pill--green">
            <Icon icon={Tick02Icon} size={12} strokeWidth={2.6} /> Sent
          </span>
        </div>
      </div>
    </div>
  );
}

function TwiceArt() {
  return (
    <div className="ft-art ft-sky ui-band ft-twice" aria-hidden="true">
      <Parallax speed={-22} className="ft-coin ft-coin-b">
        <Coin variant={1} />
      </Parallax>
      <div className="ft-rc ft-rc-1">
        <span className="ft-rc-head">Payment #2</span>
        <span className="ft-rc-amt ui-money">₦300</span>
        <span className="ui-pill ui-pill--green">
          <Icon icon={CheckmarkCircle02Icon} size={12} /> Settled
        </span>
      </div>
      <div className="ft-rc ft-rc-2">
        <span className="ft-rc-head">Payment #2</span>
        <span className="ft-rc-amt ui-money">₦300</span>
        <span className="ui-pill ui-pill--red">Copy caught</span>
      </div>
      <div className="ft-rc ft-rc-3">
        <span className="ft-shield">
          <Icon icon={Shield01Icon} size={18} />
        </span>
        <span>Account paused for review</span>
      </div>
    </div>
  );
}

function UssdArt() {
  return (
    <div className="ft-art ft-card-pad" aria-hidden="true">
      <div className="ft-ussd">
        <p>Transfer ₦3,000 to 0123456789 Kobo/Tolu?</p>
        <p>1. Yes</p>
        <p>2. No</p>
        <span className="ft-ussd-in">1</span>
      </div>
    </div>
  );
}

const TILES = [
  {
    span: 7,
    title: "Works in airplane mode",
    line: "Pay and get paid with no data and no signal.",
    art: <AirplaneArt />,
  },
  {
    span: 5,
    title: "Paid in a second",
    line: "The vendor's phone checks the payment on the spot.",
    art: <PaidArt />,
  },
  {
    span: 4,
    title: "Offline money",
    line: "Load up to ₦5,000 onto your phone for three days.",
    art: <OfflineMoneyArt />,
  },
  {
    span: 4,
    title: "Ask in Pidgin",
    line: "Vendors ask the Kobo bot how their day went.",
    art: <PidginArt />,
  },
  {
    span: 4,
    title: "Cash out daily",
    line: "Move your money to any Nigerian bank.",
    art: <CashOutArt />,
  },
  {
    span: 7,
    title: "Nobody pays twice",
    line: "Every payment is signed and numbered, so copies get caught.",
    art: <TwiceArt />,
  },
  {
    span: 5,
    title: "Top up by USSD",
    line: "No data? Dial your bank's code to add money.",
    art: <UssdArt />,
  },
];

export function Features() {
  return (
    <section className="section ft-section" id="features" aria-labelledby="ft-title">
      <header className="split-head">
        <div>
          <span className="tag">Features</span>
          <h2 id="ft-title" className="split-title">
            Built for the counter
            <br />
            at the buttery.
          </h2>
        </div>
        <p className="split-sub">Every part of Kobo was made for a busy queue with no network.</p>
      </header>

      <AnimatedContent className="ft-grid" stagger={0.1} distance={60} duration={0.85} blur={4}>
        {TILES.map((t) => (
          <article key={t.title} className={`ft-card ft-span-${t.span}`}>
            {t.art}
            <div className="ft-copy">
              <h3 className="ft-title">{t.title}</h3>
              <p className="ft-line">{t.line}</p>
            </div>
          </article>
        ))}
      </AnimatedContent>
    </section>
  );
}
