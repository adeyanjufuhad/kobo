"use client";
import { formatKobo } from "@kobo/shared/money";
import { useEffect, useState } from "react";
import { Banner } from "../../../components/ui/Banner";
import { Dialog } from "../../../components/ui/Dialog";
import { Skeleton } from "../../../components/ui/Skeleton";
import { dayLabel, timeOfDay } from "../../../components/wallet/copy";
import { TopBar } from "../../../components/wallet/TopBar";
import { TxList, type TxRow } from "../../../components/wallet/TxList";
import { useWallet } from "../../../components/wallet/WalletProvider";
import { api, type Transaction } from "../../../lib/api";
import { useOnline } from "../../../lib/online";
import * as store from "../../../lib/store";
import { isSynced, receivedRows, sentRows, transactionRows } from "../rows";

/** S10: server history plus what this phone hasn't synced yet. */
export default function History() {
  const w = useWallet();
  const online = useOnline();
  const [items, setItems] = useState<Transaction[]>();
  const [allowances, setAllowances] = useState<Awaited<ReturnType<typeof store.getAllowances>>>([]);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState<TxRow>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    void store.getAllowances().then(setAllowances);
    void store
      .getCache<Transaction[]>("transactions")
      .then((c) => setItems((cur) => cur ?? c ?? undefined));
    if (!online) return;
    api
      .transactions(50)
      .then(async (r) => {
        setItems(r.items);
        setError(false);
        await store.setCache("transactions", r.items);
      })
      .catch(() => setError(true));
  }, [online, attempt, w.sent, w.outbox]);

  // Local items the server doesn't know yet; settled ones come from the server list.
  const local =
    w.user.role === "vendor"
      ? receivedRows(w.outbox.filter((o) => o.status !== "settled"))
      : sentRows(
          w.sent.filter((p) => !isSynced(p.token, allowances)),
          allowances,
          online,
        );
  const rows = [...local, ...transactionRows(items ?? [])].sort((a, b) => b.at - a.at);

  return (
    <main className="w-page">
      <TopBar title="Activity" />
      {error && (
        <Banner tone="danger" onRetry={() => setAttempt((a) => a + 1)}>
          Kobo isn&apos;t available right now. Try again in a moment.
        </Banner>
      )}
      {items === undefined && online && !error ? (
        <>
          <Skeleton height={56} />
          <Skeleton height={56} />
          <Skeleton height={56} />
        </>
      ) : (
        <TxList rows={rows} grouped onSelect={setOpen} empty="Nothing here yet." />
      )}
      <Dialog
        open={!!open}
        title={open?.title}
        cancelLabel="Close"
        onCancel={() => setOpen(undefined)}
      >
        {open && (
          <dl className="w-details">
            <dt>Amount</dt>
            <dd className="w-mono">{formatKobo(open.amountKobo)}</dd>
            <dt>When</dt>
            <dd>
              {dayLabel(open.at)}, {timeOfDay(open.at)}
            </dd>
            <dt>Status</dt>
            <dd>{open.status.label}</dd>
            {open.explain && <dd className="w-details-explain">{open.explain}</dd>}
          </dl>
        )}
      </Dialog>
    </main>
  );
}
