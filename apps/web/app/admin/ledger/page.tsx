"use client";
// S22 Ledger check: runs GET /v1/admin/ledger-check (PAYMENTS.md §2.5).
import { useCallback, useEffect, useState } from "react";
import { Banner } from "../../../components/ui/Banner";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { Skeleton } from "../../../components/ui/Skeleton";
import { ApiError, api, type LedgerCheck } from "../../../lib/api";

export default function LedgerPage() {
  const [result, setResult] = useState<LedgerCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = useCallback(
    () =>
      api.ledgerCheck().then(
        (r) => {
          setResult(r);
          setError(null);
        },
        (err: unknown) =>
          setError(err instanceof ApiError ? err.message : "We couldn't run the check."),
      ),
    [],
  );

  useEffect(() => {
    void check();
  }, [check]);

  const run = useCallback(async () => {
    setBusy(true);
    await check();
    setBusy(false);
  }, [check]);

  return (
    <main className="adm-page">
      <div className="adm-head">
        <h1 className="adm-h1">Ledger check</h1>
        <Button variant="secondary" size="small" needsData busy={busy} onClick={() => void run()}>
          Run again
        </Button>
      </div>
      {error && (
        <Banner tone="danger" onRetry={() => void run()}>
          {error}
        </Banner>
      )}
      {!error && !result && <Skeleton height={80} />}
      {result?.ok && <Banner tone="success">All balanced. Every journal sums to zero.</Banner>}
      {result && !result.ok && (
        <Card className="adm-section">
          <h2 className="adm-h2">Problems</h2>
          <ul className="adm-problems">
            {result.problems.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </Card>
      )}
    </main>
  );
}
