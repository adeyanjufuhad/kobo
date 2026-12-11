import Image from "next/image";
import {
  AirplaneModeIcon,
  ArrowDataTransferHorizontalIcon,
  BankIcon,
  Home01Icon,
  QrCodeIcon,
  Clock01Icon,
  TelegramIcon,
  Tick02Icon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { MoneyText } from "@/components/ui/MoneyText";
import { OfflineBadge, StatusPill } from "@/components/ui/StatusPill";
import { Coin } from "@/components/ui/Coin";

const RECENT = [
  { name: "Mama Tolu", place: "Moremi Buttery", kobo: 80000, status: "offline" },
  { name: "SUB Printing", place: "Notes, 24 pages", kobo: 30000, status: "settled" },
  { name: "Seun", place: "Keke, SUB to Moremi", kobo: 20000, status: "settled" },
  { name: "Top up", place: "From GTBank", kobo: 300000, status: "in" },
] as const;

/** Picture of the Kobo web app (student home), drawn at 1240px wide inside the Safari window. */
export function HomeScreen() {
  return (
    <div className="hs">
      <header className="hs-bar">
        <span className="hs-brand">
          <Image src="/brand/kobo-logo.png" alt="" width={26} height={26} />
          Kobo
        </span>
        <nav className="hs-tabs">
          <span className="hs-tab on">
            <Icon icon={Home01Icon} size={17} /> Home
          </span>
          <span className="hs-tab">
            <Icon icon={QrCodeIcon} size={17} /> Pay
          </span>
          <span className="hs-tab">
            <Icon icon={Clock01Icon} size={17} /> Activity
          </span>
        </nav>
        <span className="hs-right">
          <OfflineBadge>Offline · ₦1,200 ready</OfflineBadge>
          <span className="hs-avatar">T</span>
        </span>
      </header>

      <div className="hs-body">
        <section className="hs-hero ui-band">
          <div className="hs-hero-copy">
            <span className="hs-kicker">
              <Icon icon={AirplaneModeIcon} size={14} strokeWidth={2.2} /> Offline money · lasts 3
              days
            </span>
            <MoneyText kobo={120000} className="hs-big" />
            <span className="hs-hero-sub">Ready to spend at any Kobo vendor, with no data.</span>
          </div>
          <div className="hs-coins" aria-hidden="true">
            <Coin variant={1} className="hs-coin hs-coin-a" />
            <Coin variant={2} className="hs-coin hs-coin-b" />
            <Coin variant={3} className="hs-coin hs-coin-c" />
          </div>
          <div className="hs-hero-card">
            <div>
              <span className="hs-card-label">Next payment</span>
              <strong className="hs-card-title">Scan the vendor&apos;s code</strong>
              <span className="hs-card-sub">Up to ₦2,000 in one payment</span>
            </div>
            <span className="hs-pay">
              <Icon icon={QrCodeIcon} size={18} strokeWidth={2} /> Pay
            </span>
          </div>
        </section>

        <div className="hs-row">
          <section className="hs-card">
            <span className="hs-ic hs-ic-green">
              <Icon icon={Wallet01Icon} size={20} />
            </span>
            <MoneyText kobo={1450000} className="hs-stat" />
            <span className="hs-stat-sub">in your wallet</span>
            <div className="hs-bar-track">
              <i className="on" />
              <i className="on" />
              <i className="on" />
              <i />
              <i />
            </div>
            <span className="hs-foot">Load ₦3,800 more to fill your offline money.</span>
          </section>
          <section className="hs-card">
            <span className="hs-ic hs-ic-gold">
              <Icon icon={ArrowDataTransferHorizontalIcon} size={20} />
            </span>
            <span className="hs-stat">
              2<small>/3</small>
            </span>
            <span className="hs-stat-sub">payments synced today</span>
            <StatusPill tone="gold">1 waiting to sync</StatusPill>
            <span className="hs-foot">It moves on its own when you&apos;re back online.</span>
          </section>
          <section className="hs-card">
            <span className="hs-ic hs-ic-blue">
              <Icon icon={TelegramIcon} size={20} />
            </span>
            <span className="hs-chat">How much I don spend today?</span>
            <span className="hs-chat hs-chat-bot">
              <MoneyText kobo={130000} /> on 3 payments. Most at Moremi Buttery.
            </span>
          </section>
        </div>

        <div className="hs-row hs-row-2">
          <section className="hs-card hs-list">
            <div className="hs-list-head">
              <strong>Recent</strong>
              <span>This week</span>
            </div>
            {RECENT.map((r) => (
              <div key={r.name + r.place} className="hs-item">
                <span className={`hs-item-ic ${r.status === "in" ? "in" : ""}`}>
                  <Icon
                    icon={r.status === "in" ? BankIcon : Tick02Icon}
                    size={16}
                    strokeWidth={2.2}
                  />
                </span>
                <span className="hs-item-text">
                  <strong>{r.name}</strong>
                  <small>{r.place}</small>
                </span>
                <MoneyText kobo={r.kobo} className="hs-item-amt" />
                {r.status === "offline" ? (
                  <StatusPill tone="gold">Paid offline</StatusPill>
                ) : r.status === "in" ? (
                  <StatusPill tone="mute">Topped up</StatusPill>
                ) : (
                  <StatusPill tone="green">Settled</StatusPill>
                )}
              </div>
            ))}
          </section>
          <section className="hs-card hs-acct">
            <strong>Your Kobo account</strong>
            <span className="hs-acct-num">0123 456 789</span>
            <span className="hs-foot">
              Send money here from any bank app, or dial your bank&apos;s USSD code.
            </span>
          </section>
        </div>
      </div>
    </div>
  );
}
