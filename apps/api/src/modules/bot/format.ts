// Every message the bot sends (TEXT-1 to TEXT-4): short lines, ₦ amounts, Lagos time, and no
// words for how Kobo works inside.
import { formatKobo } from "@kobo/shared/money";

const lagosTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** "Tue 15 Dec, 9:00 pm" in Lagos time. */
export function formatLagos(at: Date): string {
  return lagosTime.format(at).replace(/\b(am|pm)\b/i, (m) => m.toLowerCase());
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const text = {
  instructions: [
    "Hi, I'm the Kobo bot.",
    "To start, connect this chat to your Kobo account.",
    "In the Kobo app, open Connect Telegram and tap Get my code.",
    "Then send me the code like this: /link 123456",
  ].join("\n"),

  help: (role: "student" | "vendor" | "admin") =>
    [
      "Here's what I can do:",
      "/menu  show quick buttons",
      "/balance  your wallet and offline money",
      "/today  today's payments",
      ...(role === "vendor" ? ["/cashout  move money to your bank"] : []),
      "/unlink  disconnect this chat",
      "",
      'You can also ask me things like "How much did I make today?"',
    ].join("\n"),

  menu: "What would you like to do?",

  ask: (role: "student" | "vendor" | "admin") =>
    [
      "Just type your question in English, Pidgin or Yoruba. Try:",
      role === "vendor" ? '"How much did I make today?"' : '"How much did I spend today?"',
      '"Show my last 5 payments"',
      ...(role === "vendor" ? ['"Did my last cash-out go through?"'] : []),
    ].join("\n"),

  linked: (name: string) => `You're connected, ${firstName(name)}. Try /balance.`,
  badCode: "That code didn't work. Get a new one in the Kobo app.",
  linkHow: "Send /link and the 6-digit code from the Kobo app.",
  unlinked: "Done. This chat isn't connected to Kobo any more.",
  frozen: "Your account is paused while we check a payment. We've sent you the details.",
  placeholder: "I can answer questions soon. Try /balance.",

  balance: (b: {
    walletKobo: number;
    offlineKobo: number;
    offlineUntil: Date | null;
    pendingPayoutsKobo: number;
  }) =>
    [
      "Your balance",
      `Wallet ${formatKobo(b.walletKobo)}`,
      b.offlineKobo > 0 && b.offlineUntil
        ? `Offline money ${formatKobo(b.offlineKobo)} · until ${formatLagos(b.offlineUntil)}`
        : `Offline money ${formatKobo(b.offlineKobo)}`,
      ...(b.pendingPayoutsKobo > 0
        ? [`Cash-out on the way ${formatKobo(b.pendingPayoutsKobo)}`]
        : []),
    ].join("\n"),

  vendorToday: (
    s: { count: number; salesKobo: number; feesKobo: number; netKobo: number },
    pending: number | null,
  ) =>
    [
      ...(s.count === 0
        ? ["No payments yet today."]
        : [
            "Today so far",
            `${plural(s.count, "payment", "payments")} · ${formatKobo(s.salesKobo)}`,
            `Kobo fee ${formatKobo(s.feesKobo)} · You keep ${formatKobo(s.netKobo)}`,
          ]),
      ...(pending && pending > 0
        ? [`${plural(pending, "payment is", "payments are")} waiting to sync.`]
        : []),
    ].join("\n"),

  studentToday: (t: { count: number; totalKobo: number } | null) =>
    t === null
      ? "Your payments for today will show here soon. Try /balance."
      : t.count === 0
        ? "No payments yet today."
        : [
            "Today so far",
            `${plural(t.count, "payment", "payments")} · ${formatKobo(t.totalKobo)}`,
          ].join("\n"),

  cashoutVendorsOnly: "Cash out is for vendors. Your wallet money is for paying on campus.",
  cashoutTooLittle: (walletKobo: number, minKobo: number) =>
    `You have ${formatKobo(walletKobo)} in your wallet. The smallest cash-out is ${formatKobo(minKobo)}.`,
  cashoutTooMuch: (walletKobo: number) =>
    `You have ${formatKobo(walletKobo)} in your wallet. Send a smaller amount.`,
  draft: (amountKobo: number, bank: { bankName: string; accountNumber: string } | null) =>
    bank
      ? `Cash out ${formatKobo(amountKobo)} to ${bank.bankName} ••${bank.accountNumber.slice(-4)}?`
      : `Cash out ${formatKobo(amountKobo)}?`,
  amountPrompt: "How much do you want to cash out? Send just the number, like 5000.",
  amountBad: "Send just the number, like 5000.",
  payoutSent: (amountKobo: number, bankName: string, last4: string) =>
    `Cash-out of ${formatKobo(amountKobo)} to ${bankName} ••${last4} is on its way.`,
  payoutDone: (amountKobo: number, bankName: string, last4: string) =>
    `${formatKobo(amountKobo)} is in your ${bankName} account ••${last4}.`,
  payoutFailed: "That cash-out didn't go through. Your money is back in your wallet.",
  draftExpired: "This cash-out expired. Send /cashout again.",
  draftCancelled: "Cash-out cancelled. Your money stays in your wallet.",
  notYours: "You can't do that.",
};

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

/** "5000", "5,000", "₦5,000" or "5000.50" → kobo; anything else → null. */
export function parseNairaAmount(input: string): number | null {
  const cleaned = input.trim().replace(/^₦\s*/, "");
  if (!/^(\d{1,3}(,\d{3})+|\d{1,9})(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.replace(/,/g, "").split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
