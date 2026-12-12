"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banner } from "../../../components/ui/Banner";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { Dialog } from "../../../components/ui/Dialog";
import { TopBar } from "../../../components/wallet/TopBar";
import { useWallet } from "../../../components/wallet/WalletProvider";
import { api, ApiError } from "../../../lib/api";
import { logout } from "../../../lib/session";
import * as store from "../../../lib/store";
import { pendingCount, syncNow } from "../../../lib/sync";

const ROLE = { student: "Student", vendor: "Vendor", admin: "Admin" } as const;

function unsyncedMessage(n: number): string {
  return `You have ${n === 1 ? "1 payment that hasn't" : `${n} payments that haven't`} synced. Connect to the internet first.`;
}

/** S18 */
export default function Settings() {
  const w = useWallet();
  const router = useRouter();
  const [dialog, setDialog] = useState<"logout" | "remove" | null>(null);
  const [blocked, setBlocked] = useState("");
  const [busy, setBusy] = useState(false);

  /** Try to sync, then report how many payments still haven't. */
  const settleFirst = async (): Promise<number> => {
    if ((await pendingCount()) > 0) await syncNow();
    return pendingCount();
  };

  const ask = async (which: "logout" | "remove") => {
    setBusy(true);
    setBlocked("");
    const left = await settleFirst();
    setBusy(false);
    if (left > 0) return setBlocked(unsyncedMessage(left));
    setDialog(which);
  };

  const confirm = async () => {
    const which = dialog;
    setDialog(null);
    if ((await pendingCount()) > 0) return setBlocked(unsyncedMessage(await pendingCount()));
    if (which === "remove") {
      // Return what's left of the offline money now, then forget this phone's key.
      const open = await store.getOpenAllowance();
      if (open) {
        try {
          await api.closeAllowance(open.allowanceId, open.spentLog);
        } catch (err) {
          return setBlocked(
            err instanceof ApiError ? err.message : "Something went wrong. Try again.",
          );
        }
      }
      await store.clearDeviceData();
    }
    await logout();
    router.replace("/app/login");
  };

  return (
    <main className="w-page">
      <TopBar title="Settings" />
      <Card>
        <dl className="w-details">
          <dt>Name</dt>
          <dd>{w.user.name}</dd>
          {w.user.businessName && (
            <>
              <dt>Business</dt>
              <dd>{w.user.businessName}</dd>
            </>
          )}
          <dt>Phone</dt>
          <dd className="w-mono">{w.user.phone}</dd>
          <dt>Account</dt>
          <dd>{ROLE[w.user.role]}</dd>
          <dt>Version</dt>
          <dd className="w-mono">{process.env.NEXT_PUBLIC_BUILD_SHA ?? "dev"}</dd>
        </dl>
      </Card>
      {blocked && <Banner tone="warn">{blocked}</Banner>}
      <div className="w-actions">
        <Button variant="secondary" busy={busy} onClick={() => void ask("logout")}>
          Log out
        </Button>
        <Button variant="quiet" needsData busy={busy} onClick={() => void ask("remove")}>
          Remove this phone
        </Button>
      </div>

      <Dialog
        open={dialog === "logout"}
        title="Log out"
        cancelLabel="Stay"
        confirmLabel="Log out"
        destructive
        onCancel={() => setDialog(null)}
        onConfirm={() => void confirm()}
      >
        Log out of Kobo on this phone? Your offline money stays on this phone until it syncs.
      </Dialog>
      <Dialog
        open={dialog === "remove"}
        title="Remove this phone"
        cancelLabel="Stay"
        confirmLabel="Remove"
        destructive
        onCancel={() => setDialog(null)}
        onConfirm={() => void confirm()}
      >
        Remove this phone from your account? Any offline money left on it goes back to your wallet.
      </Dialog>
    </main>
  );
}
