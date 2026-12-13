"use client";
// S20 Fraud cases: newest first, Open or Resolved.
import type { FraudCaseSummary } from "@kobo/shared/api";
import { formatKobo } from "@kobo/shared/money";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Banner } from "../../../components/ui/Banner";
import { Card } from "../../../components/ui/Card";
import { Skeleton } from "../../../components/ui/Skeleton";
import { StatusPill } from "../../../components/ui/StatusPill";
import { ApiError, api } from "../../../lib/api";
import { ACTION, ACTION_TONE, CONFIDENCE, KIND, when } from "../labels";

type Status = "open" | "resolved";

interface Loaded {
  key: string;
  items?: FraudCaseSummary[];
  error?: string;
}

export default function FraudCasesPage() {
  const [status, setStatus] = useState<Status>("open");
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = `${status}:${attempt}`;

  useEffect(() => {
    let live = true;
    api.fraudCases(status).then(
      (r) => live && setLoaded({ key, items: r.items }),
      (err: unknown) =>
        live &&
        setLoaded({
          key,
          error: err instanceof ApiError ? err.message : "We couldn't load the cases.",
        }),
    );
    return () => {
      live = false;
    };
  }, [status, key]);

  // Anything loaded for another tab or attempt is stale: show the skeleton instead.
  const current = loaded?.key === key ? loaded : null;
  const items = current?.items ?? null;
  const error = current?.error ?? null;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return (
    <main className="adm-page">
      <div className="adm-head">
        <h1 className="adm-h1">Fraud cases</h1>
        <div className="adm-tabs" role="tablist" aria-label="Show">
          {(["open", "resolved"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={status === s}
              className="adm-tab"
              onClick={() => setStatus(s)}
            >
              {s === "open" ? "Open" : "Resolved"}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <Banner tone="danger" onRetry={retry}>
          {error}
        </Banner>
      )}
      {!error && items === null && <Skeleton height={180} />}
      {items?.length === 0 && (
        <Card>
          <p className="adm-muted">
            {status === "open" ? "No open cases. Nobody has paid twice." : "No resolved cases yet."}
          </p>
        </Card>
      )}
      {items && items.length > 0 && (
        <Card className="adm-table-card">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Payer</th>
                <th scope="col">What happened</th>
                <th scope="col" className="adm-num">
                  At stake
                </th>
                <th scope="col">Suggestion</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link className="adm-link" href={`/admin/fraud/case?id=${c.id}`}>
                      {when(c.createdAt)}
                    </Link>
                  </td>
                  <td>{c.payerName}</td>
                  <td>{KIND[c.kind]}</td>
                  <td className="adm-num">{formatKobo(c.atStakeKobo)}</td>
                  <td>
                    {c.suggestedAction ? (
                      <span className="adm-stack">
                        <StatusPill tone={ACTION_TONE[c.suggestedAction]}>
                          {ACTION[c.suggestedAction]}
                        </StatusPill>
                        {c.confidence && (
                          <span className="adm-muted">{CONFIDENCE[c.confidence]}</span>
                        )}
                      </span>
                    ) : (
                      <span className="adm-muted">Review pending</span>
                    )}
                  </td>
                  <td>
                    <StatusPill tone={c.status === "open" ? "gold" : "mute"}>
                      {c.status === "open" ? "Open" : "Resolved"}
                    </StatusPill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </main>
  );
}
