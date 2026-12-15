// Novac top-ups (PAYMENTS.md §3.3, TASK-03 David, built by Fuhad). Money enters Kobo only here,
// and only for an event Novac itself confirms (MONEY-4).
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { getDb } from "../../db/client";
import { ApiError } from "../../lib/errors";
import { env } from "../../lib/env";
import { postJournal, systemAccount, userAccount } from "../ledger";
import {
  CARD_SEEN,
  cardReference,
  createCardCheckout,
  createVirtualAccount,
  fetchTransaction,
  getVirtualAccount,
  NovacError,
  parseWebhook,
  usedCard,
  verifyWebhook,
  virtualAccountReference,
  type NovacEvent,
  type NovacTransaction,
  type VirtualAccount,
} from "./novac";
import { cardTopups, novacEvents, virtualAccounts } from "./schema";

export interface TopupAccount {
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export interface StoredEvent {
  id: string;
  type: string;
  receivedAt: string;
  processedAt: string | null;
  error: string | null;
}

// Payout results go to whoever registers (payouts, TASK-05). Until then events are stored and
// marked "no handler", so they can be replayed once the handler exists.
export type PayoutResultHandler = (
  reference: string,
  status: "succeeded" | "failed",
  reason?: string,
) => Promise<void>;
let payoutHandler: PayoutResultHandler | null = null;

export function onPayoutResult(handler: PayoutResultHandler | null): void {
  payoutHandler = handler;
}

// Virtual accounts ---------------------------------------------------------------------------

async function storedAccount(userId: string): Promise<TopupAccount | null> {
  const [row] = await getDb()
    .select({
      bankName: virtualAccounts.bankName,
      accountNumber: virtualAccounts.accountNumber,
      accountName: virtualAccounts.accountName,
    })
    .from(virtualAccounts)
    .where(eq(virtualAccounts.userId, userId))
    .limit(1);
  return row ?? null;
}

const unavailable = () =>
  new ApiError(
    "novac_unavailable",
    503,
    "Our payment partner isn't answering. Try again in a minute.",
  );

/**
 * The person's own bank account for top-ups, created at Novac the first time. Two parallel
 * calls make one account: the Novac reference is fixed per user, user_id is unique here, and
 * the loser re-reads.
 */
export async function getOrCreateVirtualAccount(user: {
  id: string;
  name: string;
  phone: string;
}): Promise<TopupAccount> {
  const existing = await storedAccount(user.id);
  if (existing) return existing;

  let account: VirtualAccount;
  try {
    account = await createVirtualAccount(user);
  } catch (err) {
    if (!(err instanceof NovacError)) throw err;
    // A parallel call may have won, or Novac may already hold this reference from a try
    // whose answer we lost.
    const raced = await storedAccount(user.id);
    if (raced) return raced;
    // The reason, never the key or Novac's body (NovacError messages carry neither).
    console.error("[payments] create virtual account failed", err.code, err.message);
    if (err.code === "unavailable") throw unavailable();
    try {
      account = await getVirtualAccount(virtualAccountReference(user.id));
    } catch {
      throw unavailable();
    }
  }

  await getDb()
    .insert(virtualAccounts)
    .values({
      userId: user.id,
      providerRef: account.reference,
      bankName: account.bankName,
      accountNumber: account.accountNumber,
      accountName: account.accountName,
    })
    .onConflictDoNothing();
  const stored = await storedAccount(user.id);
  if (!stored) throw unavailable();
  return stored;
}

// Card top-ups -------------------------------------------------------------------------------

/**
 * Start a card payment. Who it's for and how much is saved here first; nothing is credited
 * until Novac's webhook says this reference was paid (creditCard).
 */
export async function startCardTopup(
  user: { id: string; name: string },
  amountKobo: number,
): Promise<{ reference: string; checkoutUrl: string }> {
  const webUrl = (process.env.WEB_URL || env.WEB_URL || "").replace(/\/+$/, "");
  if (!webUrl) {
    console.error("[payments] WEB_URL is not set, so Novac can't send people back to Kobo");
    throw unavailable();
  }
  const reference = cardReference(uuidv7());
  await getDb().insert(cardTopups).values({ reference, userId: user.id, amountKobo });
  try {
    const { url } = await createCardCheckout({
      reference,
      amountKobo,
      redirectUrl: `${webUrl}/app/topup`,
      user,
    });
    return { reference, checkoutUrl: url };
  } catch (err) {
    if (!(err instanceof NovacError)) throw err;
    console.error("[payments] card checkout failed", err.code, err.message);
    throw unavailable();
  }
}

// Webhooks -----------------------------------------------------------------------------------

function eventKey(event: NovacEvent, rawBody: string): string {
  if (event.type === "other") {
    return `other:${createHash("sha256").update(rawBody).digest("hex").slice(0, 32)}`;
  }
  return `${event.type}:${event.reference}`;
}

/** What we keep of a body: everything except card details, which we never need. */
function storable(rawBody: string): unknown {
  const body = JSON.parse(rawBody) as Record<string, unknown>;
  const data = body.data;
  if (data && typeof data === "object" && !Array.isArray(data) && "card" in data) {
    const { card: _card, ...rest } = data as Record<string, unknown>;
    const seen = usedCard(data as Record<string, unknown>);
    return { ...body, data: seen ? { ...rest, [CARD_SEEN]: true } : rest };
  }
  return body;
}

const toStored = (row: typeof novacEvents.$inferSelect): StoredEvent => ({
  id: row.id,
  type: row.type,
  receivedAt: row.receivedAt.toISOString(),
  processedAt: row.processedAt?.toISOString() ?? null,
  error: row.error,
});

class EventProblem extends Error {}

/** Novac's own record of a payment, or the reason it can't be credited (MONEY-4). */
async function confirmedPayment(reference: string): Promise<NovacTransaction> {
  const confirmed = await fetchTransaction(reference);
  if (!confirmed) throw new EventProblem("Novac has no such transaction");
  if (confirmed.status !== "successful") {
    throw new EventProblem(`Novac says the transaction is ${confirmed.status}`);
  }
  if (confirmed.currency.toUpperCase() !== "NGN") {
    throw new EventProblem(`unexpected currency ${confirmed.currency}`);
  }
  if (confirmed.amountKobo <= 0) throw new EventProblem("amount is not positive");
  return confirmed;
}

async function postTopup(userId: string, reference: string, amountKobo: number, label: string) {
  await postJournal(
    "topup",
    reference,
    [
      { accountId: await systemAccount("novac_clearing"), amountKobo: -amountKobo },
      { accountId: await userAccount(userId, "wallet"), amountKobo },
    ],
    { meta: { label } },
  );
}

/**
 * A card payment is credited only here, from a checked webhook. The verify call is a second
 * check, never the trigger: in test mode Novac answers "successful" for a checkout nobody has
 * paid (PAYMENTS.md §3.1), so the app coming back from Novac's page must not credit anything.
 */
async function creditCard(event: Extract<NovacEvent, { type: "card_paid" }>) {
  const [started] = await getDb()
    .select({ userId: cardTopups.userId, amountKobo: cardTopups.amountKobo })
    .from(cardTopups)
    .where(eq(cardTopups.reference, event.reference))
    .limit(1);
  if (!started) throw new EventProblem("unknown card payment");
  const confirmed = await confirmedPayment(event.reference);
  if (confirmed.amountKobo !== started.amountKobo || event.amountKobo !== started.amountKobo) {
    throw new EventProblem("the amount paid isn't the amount asked for");
  }
  await postTopup(started.userId, event.reference, started.amountKobo, "Card top-up");
}

async function creditTopup(event: Extract<NovacEvent, { type: "virtual_account_funded" }>) {
  const [account] = await getDb()
    .select({ userId: virtualAccounts.userId, accountNumber: virtualAccounts.accountNumber })
    .from(virtualAccounts)
    .where(eq(virtualAccounts.accountNumber, event.accountNumber))
    .limit(1);
  if (!account) throw new EventProblem("unknown account number");

  // Credit only what Novac confirms, never what the body says (MONEY-4).
  const confirmed = await confirmedPayment(event.reference);
  if (confirmed.accountNumber && confirmed.accountNumber !== account.accountNumber) {
    throw new EventProblem("Novac's account number doesn't match the webhook");
  }
  await postTopup(account.userId, event.reference, confirmed.amountKobo, "Top-up");
}

async function processEvent(id: string, event: NovacEvent | null): Promise<StoredEvent> {
  let error: string | null = null;
  try {
    if (!event) throw new EventProblem("body isn't an event we can read");
    if (event.type === "virtual_account_funded") {
      await creditTopup(event);
    } else if (event.type === "card_paid") {
      await creditCard(event);
    } else if (event.type === "transfer_succeeded" || event.type === "transfer_failed") {
      if (!payoutHandler) {
        error = "no handler";
      } else {
        await payoutHandler(
          event.reference,
          event.type === "transfer_succeeded" ? "succeeded" : "failed",
        );
      }
    }
  } catch (err) {
    error =
      err instanceof EventProblem || err instanceof NovacError ? err.message : "processing failed";
    if (!(err instanceof EventProblem)) {
      console.error("[payments] novac event failed", id, err instanceof Error ? err.message : err);
    }
  }
  const [row] = await getDb()
    .update(novacEvents)
    .set({ processedAt: new Date(), error })
    .where(eq(novacEvents.id, id))
    .returning();
  return toStored(row!);
}

/**
 * POST /v1/webhooks/novac, PAYMENTS.md §3.3. 401 if the check fails (nothing stored); otherwise
 * always 200, so Novac doesn't retry forever. A failed event keeps its error for replay.
 */
export async function handleWebhook(
  rawBody: string,
  headers: Headers,
  url?: string,
): Promise<{ status: 200 | 401; event?: StoredEvent }> {
  if (!verifyWebhook(rawBody, headers, url)) {
    console.warn("[payments] novac_webhook_bad_signature");
    return { status: 401 };
  }
  const event = parseWebhook(rawBody);
  if (!event) {
    console.warn("[payments] novac webhook body isn't JSON; ignored");
    return { status: 200 };
  }

  const db = getDb();
  const key = eventKey(event, rawBody);
  const [inserted] = await db
    .insert(novacEvents)
    .values({ id: uuidv7(), eventKey: key, type: event.type, payload: storable(rawBody) })
    .onConflictDoNothing({ target: novacEvents.eventKey })
    .returning();
  let row = inserted;
  if (!row) {
    [row] = await db.select().from(novacEvents).where(eq(novacEvents.eventKey, key)).limit(1);
    if (row?.processedAt) return { status: 200, event: toStored(row) };
  }
  return { status: 200, event: await processEvent(row!.id, event) };
}

/** POST /v1/admin/novac-events/:id/replay: run one stored event again (top-ups stay once). */
export async function replayEvent(id: string): Promise<StoredEvent | null> {
  const [row] = await getDb().select().from(novacEvents).where(eq(novacEvents.id, id)).limit(1);
  if (!row) return null;
  return processEvent(row.id, parseWebhook(JSON.stringify(row.payload)));
}
