"use client";
// S4 / S11: the dashboard from the landing page's picture, with this person's real numbers.
import {
  AirplaneModeIcon,
  ArrowDataTransferHorizontalIcon,
  BankIcon,
  MoneyReceive01Icon,
  QrCodeIcon,
  TelegramIcon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import { MAX_ALLOWANCE_KOBO, MAX_PAYMENT_KOBO, MIN_PAYMENT_KOBO } from "@kobo/engine";
import { formatKobo } from "@kobo/shared/money";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ButtonLink } from "../../components/ui/Button";
import { Coin } from "../../components/ui/Coin";
import { Icon } from "../../components/ui/Icon";
import { MoneyText } from "../../components/ui/MoneyText";
import { Skeleton } from "../../components/ui/Skeleton";
import { StatusPill } from "../../components/ui/StatusPill";
import { lagosToday, shortWhen } from "../../components/wallet/copy";
import { InstallPrompt } from "../../components/wallet/InstallPrompt";
import { TxList, type TxRow } from "../../components/wallet/TxList";
import { useWallet } from "../../components/wallet/WalletProvider";
import {
  api,
  type TopupAccount,
  type Transaction,
  type VendorBank,
  type VendorSummary,
} from "../../lib/api";
import { nowSeconds } from "../../lib/device";
import { useOnline } from "../../lib/online";
import * as store from "../../lib/store";
import { receivedRows, sentRows, transactionRows } from "./rows";

const lagosDay = (ms: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date(ms));

/** "0123 456 789" */
function groupAccount(n: string): string {
  return n.length === 10 ? `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}` : n;
}

function Hero({
  kicker,
  kobo,
  sub,
  card,
}: {
  kicker: string;
  kobo: number;
  sub: string;
  card: { label: string; title: string; sub: string; action: ReactNode };
}) {
  return (
    <section className="w-hero ui-band">
      <div className="w-hero-copy">
        <span className="w-kicker">
          <Icon icon={AirplaneModeIcon} size={14} strokeWidth={2.2} /> {kicker}
        </span>
        <MoneyText kobo={kobo} className="w-big" />
        <span className="w-hero-sub">{sub}</span>
      </div>
      <div className="w-coins" aria-hidden="true">
        <Coin variant={1} className="w-coin w-coin-a" />
        <Coin variant={2} className="w-coin w-coin-b" />
        <Coin variant={3} className="w-coin w-coin-c" />
      </div>
      <div className="w-hero-card">
        <div>
          <span className="w-card-label">{card.label}</span>
          <strong className="w-card-head">{card.title}</strong>
          <span className="w-card-sub">{card.sub}</span>
        </div>
        {card.action}
      </div>
    </section>
  );
}

function Bars({ filled }: { filled: number }) {
  return (
    <div className="w-track" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <i key={i} className={i < filled ? "on" : ""} />
      ))}
    </div>
  );
}

function SyncCard({
  synced,
  total,
  waiting,
  onSync,
}: {
  synced: number;
  total: number;
  waiting: number;
  onSync?: () => void;
}) {
  return (
    <section className="w-dcard">
      <span className="w-ic w-ic-gold">
        <Icon icon={ArrowDataTransferHorizontalIcon} size={20} />
      </span>
      <span className="w-stat">
        {synced}
        <small>/{total}</small>
      </span>
      <span className="w-stat-sub">payments synced today</span>
      {waiting > 0 ? (
        onSync ? (
          <button type="button" className="ui-pill ui-pill--gold w-pill-btn" onClick={onSync}>
            Waiting to sync: {waiting}
          </button>
        ) : (
          <StatusPill tone="gold">Waiting to sync: {waiting}</StatusPill>
        )
      ) : (
        <StatusPill tone="green">All synced</StatusPill>
      )}
      <span className="w-foot">It moves on its own when you&apos;re back online.</span>
    </section>
  );
}

function TelegramCard({ linked }: { linked: boolean }) {
  return (
    <section className="w-dcard">
      <span className="w-ic w-ic-blue">
        <Icon icon={TelegramIcon} size={20} />
      </span>
      <span className="w-chat">How much I don spend today?</span>
      <span className="w-chat w-chat-bot">
        {linked ? "Ask me on Telegram any time." : "Connect Telegram to ask about your money."}
      </span>
      <Link href="/app/telegram" className="w-chip-btn">
        {linked ? "Connected" : "Connect Telegram"}
      </Link>
    </section>
  );
}

function RecentCard({ rows, empty }: { rows: TxRow[]; empty: string }) {
  return (
    <section className="w-dcard w-list">
      <div className="w-list-head">
        <strong>Recent</strong>
        <Link href="/app/history">See all</Link>
      </div>
      <TxList rows={rows} empty={empty} />
    </section>
  );
}

function StudentHome() {
  const w = useWallet();
  const online = useOnline();
  const [allowances, setAllowances] = useState<Awaited<ReturnType<typeof store.getAllowances>>>([]);
  const [account, setAccount] = useState<TopupAccount>();
  const [history, setHistory] = useState<Transaction[]>([]);

  useEffect(() => {
    void store.getAllowances().then(setAllowances);
  }, [w.sent, w.payer]);

  useEffect(() => {
    void store.getCache<TopupAccount>("topupAccount").then(setAccount);
    void store.getCache<Transaction[]>("transactions").then((t) => setHistory(t ?? []));
    if (!online) return;
    api
      .transactions(10)
      .then(async (r) => {
        setHistory(r.items);
        await store.setCache("transactions", r.items);
      })
      .catch(() => undefined);
  }, [online, w.me]);

  if (!w.loaded) return <Skeleton height={230} />;
  const frozen = w.user.frozen;
  const expired = !!w.payer && nowSeconds() > w.payer.expiresAt;
  const wallet = w.me?.balances.walletKobo;
  const ready = w.readyKobo;
  const maxPay = Math.min(MAX_PAYMENT_KOBO, w.payer?.maxPaymentKobo ?? MAX_PAYMENT_KOBO);

  const kicker =
    ready > 0 && w.payer
      ? `Offline money · until ${shortWhen(w.payer.expiresAt)}`
      : expired
        ? "Offline money · expired"
        : "Offline money · lasts 3 days";
  const card =
    ready > 0
      ? {
          label: frozen ? "Account paused" : "Next payment",
          title: frozen ? "Payments are on hold" : "Scan the vendor's code",
          sub: frozen
            ? "Check Telegram or contact us."
            : `Up to ${formatKobo(maxPay)} in one payment`,
          action: (
            <ButtonLink href="/app/pay/scan" disabled={frozen} size="small">
              <Icon icon={QrCodeIcon} size={18} strokeWidth={2} /> Pay
            </ButtonLink>
          ),
        }
      : (wallet ?? 0) > 0
        ? {
            label: frozen ? "Account paused" : "Before you go offline",
            title: frozen ? "Payments are on hold" : "Load offline money",
            sub: frozen
              ? "Check Telegram or contact us."
              : `Up to ${formatKobo(MAX_ALLOWANCE_KOBO)} for 3 days`,
            action: (
              <ButtonLink href="/app/load" needsData disabled={frozen} size="small">
                Load
              </ButtonLink>
            ),
          }
        : {
            label: frozen ? "Account paused" : "Start here",
            title: frozen ? "Payments are on hold" : "Add money to start",
            sub: frozen ? "Check Telegram or contact us." : "It takes a minute.",
            action: (
              <ButtonLink href="/app/topup" needsData disabled={frozen} size="small">
                Top up
              </ButtonLink>
            ),
          };

  const room = Math.max(0, MAX_ALLOWANCE_KOBO - ready);
  const canLoad = Math.min(room, wallet ?? 0);
  const today = lagosToday();
  const sentToday = w.sent.filter((p) => lagosDay(p.at * 1000) === today);
  const recentLocal = sentRows(w.sent.slice(0, 5), allowances, online);
  const recentServer = transactionRows(history.filter((t) => t.kind !== "settlement"));
  const recent = [...recentLocal, ...recentServer].sort((a, b) => b.at - a.at).slice(0, 5);
  const syncedToday = sentRows(sentToday, allowances, online).filter(
    (r) => r.status.label === "Settled",
  ).length;

  return (
    <>
      <Hero
        kicker={kicker}
        kobo={ready}
        sub={
          frozen
            ? "Your account is paused while a person checks."
            : ready > 0
              ? "Ready to spend at any Kobo vendor, with no data."
              : "Load some from your wallet to pay with no data."
        }
        card={card}
      />
      <div className="w-row">
        <section className="w-dcard">
          <span className="w-ic w-ic-green">
            <Icon icon={Wallet01Icon} size={20} />
          </span>
          {wallet === undefined ? (
            <Skeleton height={34} width={140} />
          ) : (
            <MoneyText kobo={wallet} className="w-stat" />
          )}
          <span className="w-stat-sub">in your wallet</span>
          <Bars filled={Math.round((ready / MAX_ALLOWANCE_KOBO) * 5)} />
          <span className="w-foot">
            {room === 0
              ? "Your offline money is full."
              : canLoad > 0
                ? `Load ${formatKobo(canLoad)} more to fill your offline money.`
                : "Top up to load offline money."}
          </span>
          <span className="w-chips-row">
            <Link href="/app/topup" className="w-chip-btn">
              Top up
            </Link>
            {canLoad > 0 && !frozen && (
              <Link href="/app/load" className="w-chip-btn">
                {w.payer ? "Renew offline money" : "Load offline money"}
              </Link>
            )}
          </span>
        </section>
        <SyncCard synced={syncedToday} total={sentToday.length} waiting={w.pending} />
        <TelegramCard linked={w.user.telegramLinked} />
      </div>
      <div className="w-row w-row-2">
        <RecentCard rows={recent} empty="Your payments show up here." />
        <section className="w-dcard w-acct">
          <strong>Your Kobo account</strong>
          {account ? (
            <span className="w-acct-num">{groupAccount(account.accountNumber)}</span>
          ) : (
            <Link href="/app/topup" className="w-chip-btn">
              Get your account number
            </Link>
          )}
          <span className="w-foot">
            Send money here from any bank app, or dial your bank&apos;s USSD code.
          </span>
        </section>
      </div>
    </>
  );
}

function VendorHome() {
  const w = useWallet();
  const online = useOnline();
  const [summary, setSummary] = useState<VendorSummary>();
  const [bank, setBank] = useState<VendorBank>();

  useEffect(() => {
    const date = lagosToday();
    void store.getCache<VendorBank>("bank").then(setBank);
    void store.getCache<VendorSummary>("summary").then((s) => {
      if (s?.date === date) setSummary((cur) => cur ?? s);
    });
    if (!online) return;
    api
      .vendorSummary(date)
      .then(async (s) => {
        setSummary(s);
        await store.setCache("summary", s);
      })
      .catch((err: unknown) => console.warn("[home] summary unavailable", err));
  }, [online, w.outbox]);

  if (!w.loaded) return <Skeleton height={230} />;
  const today = lagosToday();
  const outToday = w.outbox.filter((o) => lagosDay(o.receivedAt * 1000) === today);
  const waitingToday = outToday.filter((o) => o.status === "waiting");
  const waiting = w.outbox.filter((o) => o.status === "waiting").length;
  const total = (summary?.salesKobo ?? 0) + waitingToday.reduce((n, o) => n + o.amountKobo, 0);
  const count = (summary?.count ?? 0) + waitingToday.length;
  const wallet = w.me?.balances.walletKobo;

  return (
    <>
      <Hero
        kicker={`Today · ${count === 1 ? "1 payment" : `${count} payments`}`}
        kobo={total}
        sub={
          w.user.frozen
            ? "Your account is paused while a person checks."
            : "Payments save on this phone and sync when you're online."
        }
        card={{
          label: "Next customer",
          title: "Type the amount, show your code",
          sub: `${formatKobo(MIN_PAYMENT_KOBO)} to ${formatKobo(MAX_PAYMENT_KOBO)} in one payment`,
          action: (
            <ButtonLink href="/app/receive" size="small">
              <Icon icon={MoneyReceive01Icon} size={18} strokeWidth={2} /> Receive
            </ButtonLink>
          ),
        }}
      />
      <div className="w-row">
        <section className="w-dcard">
          <span className="w-ic w-ic-green">
            <Icon icon={Wallet01Icon} size={20} />
          </span>
          {wallet === undefined ? (
            <Skeleton height={34} width={140} />
          ) : (
            <MoneyText kobo={wallet} className="w-stat" />
          )}
          <span className="w-stat-sub">in your wallet</span>
          <span className="w-foot">Cash out to your bank any time.</span>
          {!w.user.frozen && (
            <Link href="/app/cashout" className="w-chip-btn">
              Cash out
            </Link>
          )}
        </section>
        <SyncCard
          synced={outToday.filter((o) => o.status === "settled").length}
          total={outToday.length}
          waiting={waiting}
          onSync={online ? () => void w.sync() : undefined}
        />
        <TelegramCard linked={w.user.telegramLinked} />
      </div>
      <div className="w-row w-row-2">
        <RecentCard
          rows={receivedRows(w.outbox.slice(0, 5))}
          empty="Payments you receive show up here."
        />
        <section className="w-dcard w-acct">
          <span className="w-ic w-ic-green">
            <Icon icon={BankIcon} size={20} />
          </span>
          <strong>Your bank</strong>
          {bank ? (
            <span className="w-acct-num">
              {bank.bankName} ••{bank.accountNumberLast4}
            </span>
          ) : (
            <Link href="/app/cashout" className="w-chip-btn">
              Add your bank
            </Link>
          )}
          <span className="w-foot">Cash-outs go here. Kobo checks the name before it sends.</span>
        </section>
      </div>
    </>
  );
}

export default function Home() {
  const { user } = useWallet();
  return (
    <main className="w-dash">
      <InstallPrompt />
      {user.role === "vendor" ? <VendorHome /> : <StudentHome />}
    </main>
  );
}
