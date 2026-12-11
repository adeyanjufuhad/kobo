"use client";
import { formatKobo } from "@kobo/shared/money";
import { useOnline, useSyncing } from "../../lib/online";

/** The four states from SCREENS.md: hidden, `Offline · ₦1,200 ready`, `Offline`, `Syncing…`. */
export function OfflinePillView({
  online,
  syncing,
  readyKobo,
}: {
  online: boolean;
  syncing: boolean;
  readyKobo: number;
}) {
  if (syncing) {
    return (
      <span className="ui-offline ui-offline--sync" role="status">
        <span className="ui-offline-dot" />
        Syncing…
      </span>
    );
  }
  if (online) return null;
  return (
    <span className="ui-offline" role="status">
      <span className="ui-offline-dot" />
      {readyKobo > 0 ? `Offline · ${formatKobo(readyKobo)} ready` : "Offline"}
    </span>
  );
}

export function OfflinePill({ readyKobo }: { readyKobo: number }) {
  return <OfflinePillView online={useOnline()} syncing={useSyncing()} readyKobo={readyKobo} />;
}
