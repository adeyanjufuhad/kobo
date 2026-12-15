import { LockIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import ShinyText from "@/components/reactbits/ShinyText";

const STUDENT = [
  "Pay any Kobo vendor, online or offline",
  "Up to ₦5,000 of offline money",
  "Top up from any bank app or USSD",
  "Ask the Kobo bot about your spending",
  "No fee on any payment",
];
const VENDOR = [
  "Your own payment code for the counter",
  "Get paid with no data on either phone",
  "Cash out to any Nigerian bank",
  "Daily totals from the Kobo bot, in Pidgin",
  "Less than POS. Free for your customers.",
];
const LATER = ["Cash out in minutes", "Sales by day and by item", "Hall and department dues"];

function List({ items }: { items: string[] }) {
  return (
    <ul className="pr-list">
      {items.map((item) => (
        <li key={item} className="pr-item">
          <span className="pr-check">
            <Icon icon={Tick02Icon} size={12} strokeWidth={2.8} />
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function Pricing() {
  return (
    <section className="section" id="pricing" aria-labelledby="pricing-title">
      <header className="center-head">
        <span className="eyebrow">
          <ShinyText text="Pricing" color="var(--green-600)" shineColor="var(--mint)" speed={2.6} />
        </span>
        <h2 id="pricing-title" className="split-title">
          Free for students.
          <br />
          Fair for vendors.
        </h2>
      </header>

      <AnimatedContent className="pr-grid" stagger={0.12} distance={70} duration={0.9} blur={4}>
        <SpotlightCard
          theme="light"
          spotlightColor="color-mix(in srgb, var(--green-500) 20%, transparent)"
          borderGlow={0}
          className="pr-card pr-card-free"
        >
          <div className="pr-head">
            <h3 className="pr-name">Students</h3>
            <span className="pr-pill pr-pill-live">Available now</span>
          </div>
          <div className="pr-price">
            <span className="pr-amount">₦0</span>
            <span className="pr-period">/ forever</span>
          </div>
          <p className="pr-line">Paying with Kobo never costs you anything.</p>
          <List items={STUDENT} />
          <a href="/app/register" className="btn btn-primary btn-lg pr-btn">
            Get Kobo
          </a>
        </SpotlightCard>

        <SpotlightCard
          theme="light"
          spotlightColor="color-mix(in srgb, var(--green-500) 20%, transparent)"
          borderGlow={0}
          className="pr-card"
        >
          <div className="pr-head">
            <h3 className="pr-name">Vendors</h3>
            <span className="pr-pill pr-pill-live">Available now</span>
          </div>
          <div className="pr-price">
            <span className="pr-amount">0.5%</span>
            <span className="pr-period">/ payment</span>
          </div>
          <p className="pr-line">Only on payments that settle. Nothing to set up.</p>
          <List items={VENDOR} />
          <a href="/app/register" className="btn btn-white btn-lg pr-btn pr-btn-wait">
            Sell with Kobo
          </a>
        </SpotlightCard>

        <SpotlightCard
          theme="light"
          spotlightColor="color-mix(in srgb, var(--green-500) 20%, transparent)"
          borderGlow={0}
          className="pr-card"
        >
          <div className="pr-head">
            <h3 className="pr-name">Instant cash-out</h3>
            <span className="pr-pill">Coming later</span>
          </div>
          <div className="pr-price">
            <span className="pr-blur-price" aria-hidden="true">
              <span className="pr-amount">₦00</span>
              <span className="pr-period">/ cash-out</span>
            </span>
            <span className="sr-only">Price not set yet</span>
          </div>
          <p className="pr-line">For vendors who need the money in minutes.</p>
          <ul className="pr-list pr-list-blur">
            {LATER.map((item) => (
              <li key={item} className="pr-item">
                <span className="pr-lock">
                  <Icon icon={LockIcon} size={11} strokeWidth={2.4} />
                </span>
                <span className="pr-blur-text">{item}</span>
              </li>
            ))}
          </ul>
          <span className="btn btn-white btn-lg pr-btn pr-btn-wait" aria-disabled="true">
            Not yet
          </span>
        </SpotlightCard>
      </AnimatedContent>
      <p className="pr-note">
        Kobo is a small pilot for the GDG OAU Builders Jam. It uses real money, so start small.
        Cash-outs to a bank open once Novac approves our server.
      </p>
    </section>
  );
}
