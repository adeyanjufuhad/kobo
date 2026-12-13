"use client";
// S21: the agent's summary and suggestion, the evidence, and the decision. Both actions are
// secondary buttons (no primary: both are serious) and stay disabled until a note is written.
import type { FraudCase, FraudResolution } from "@kobo/shared/api";
import { formatKobo } from "@kobo/shared/money";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Banner } from "../../../../components/ui/Banner";
import { Button } from "../../../../components/ui/Button";
import { Card } from "../../../../components/ui/Card";
import { Skeleton } from "../../../../components/ui/Skeleton";
import { StatusPill } from "../../../../components/ui/StatusPill";
import { ApiError, api } from "../../../../lib/api";
import { ACTION, ACTION_TONE, CONFIDENCE, KIND, TX_KIND, when } from "../../labels";

const NOTE_MIN = 5;
const NOTE_MAX = 500;

export function CaseView({ id }: { id: string }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; c?: FraudCase; error?: string } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<FraudResolution | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const key = `${id}:${attempt}`;

  useEffect(() => {
    let live = true;
    api.fraudCase(id).then(
      (r) => live && setLoaded({ key, c: r.case }),
      (err: unknown) =>
        live &&
        setLoaded({
          key,
          error: err instanceof ApiError ? err.message : "We couldn't load this case.",
        }),
    );
    return () => {
      live = false;
    };
  }, [id, key]);

  const current = loaded?.key === key ? loaded : null;
  const c = current?.c ?? null;
  const loadError = current?.error ?? null;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const setCase = (next: FraudCase) => setLoaded({ key, c: next });

  async function decide(action: FraudResolution) {
    setBusy(action);
    setActionError(null);
    try {
      setCase((await api.resolveFraudCase(id, action, note.trim())).case);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "That didn't go through. Try again.");
    } finally {
      setBusy(null);
    }
  }

  if (loadError) {
    return (
      <main className="adm-page">
        <Banner tone="danger" onRetry={retry}>
          {loadError}
        </Banner>
      </main>
    );
  }
  if (!c) {
    return (
      <main className="adm-page" aria-busy="true">
        <Skeleton height={28} width="40%" />
        <Skeleton height={140} />
        <Skeleton height={180} />
      </main>
    );
  }

  const e = c.evidence;
  const noteOk = note.trim().length >= NOTE_MIN && note.trim().length <= NOTE_MAX;

  return (
    <main className="adm-page">
      <Link className="adm-link adm-back" href="/admin/fraud">
        All cases
      </Link>
      <div className="adm-head">
        <h1 className="adm-h1">{c.payerName}</h1>
        <StatusPill tone={c.payer.frozen ? "red" : "green"}>
          {c.payer.frozen ? "Account frozen" : "Account active"}
        </StatusPill>
      </div>
      <p className="adm-muted">
        {KIND[e.kind]} · opened {when(c.createdAt)} · {formatKobo(c.atStakeKobo)} covered (
        {formatKobo(e.cover.fromWalletKobo)} from their wallet, {formatKobo(e.cover.fromLossKobo)}{" "}
        by Kobo)
      </p>

      <Card className="adm-section">
        <h2 className="adm-h2">Review</h2>
        {c.summary === null ? (
          <p className="adm-muted">
            The review hasn&apos;t come back yet ({c.reviewAttempts} tries). It retries every 15
            minutes. The evidence below is complete.
          </p>
        ) : (
          <>
            <p className="adm-summary">{c.summary}</p>
            <div className="adm-row">
              {c.suggestedAction && (
                <StatusPill tone={ACTION_TONE[c.suggestedAction]}>
                  Suggests: {ACTION[c.suggestedAction]}
                </StatusPill>
              )}
              {c.confidence && <span className="adm-muted">{CONFIDENCE[c.confidence]}</span>}
            </div>
            {c.likelyInnocentReason && (
              <p>
                <strong>Likely innocent reason:</strong> {c.likelyInnocentReason}
              </p>
            )}
            {c.messageToUser && (
              <p className="adm-muted">
                <strong>Sent to the payer:</strong> “{c.messageToUser}”
              </p>
            )}
          </>
        )}
        <p className="adm-fine">The review explains. It never moves money or changes the freeze.</p>
      </Card>

      <section className="adm-section" aria-labelledby="adm-payments">
        <h2 className="adm-h2" id="adm-payments">
          The payments
        </h2>
        <div className="adm-pair">
          {e.payments.map((p, i) => (
            <Card key={i} className="adm-payment" data-testid="adm-payment">
              <StatusPill tone={p.settledFirst ? "green" : "red"}>
                {p.settledFirst ? "Settled first" : "Conflict"}
              </StatusPill>
              <dl className="adm-dl">
                <dt>Vendor</dt>
                <dd>{p.vendorName}</dd>
                <dt>Amount</dt>
                <dd>{formatKobo(p.amountKobo)}</dd>
                <dt>Signed</dt>
                <dd>{when(p.at)}</dd>
                <dt>Payment number</dt>
                <dd>{p.seq}</dd>
                <dt>Spent after this</dt>
                <dd>{formatKobo(p.cumulativeKobo)}</dd>
              </dl>
            </Card>
          ))}
        </div>
        <p className="adm-muted">
          {e.hints.secondsBetweenTokens} seconds apart ·{" "}
          {e.hints.differentVendors ? "different vendors" : "the same vendor"} ·{" "}
          {e.hints.sameDeviceKey ? "same phone key" : "different phone keys"}
        </p>
      </section>

      <div className="adm-pair">
        <Card className="adm-section">
          <h2 className="adm-h2">Offline money</h2>
          <dl className="adm-dl">
            <dt>Loaded</dt>
            <dd>{formatKobo(e.allowance.amountKobo)}</dd>
            <dt>Most per payment</dt>
            <dd>{formatKobo(e.allowance.maxPaymentKobo)}</dd>
            <dt>Issued</dt>
            <dd>{when(e.allowance.issuedAt)}</dd>
            <dt>Expires</dt>
            <dd>{when(e.allowance.expiresAt)}</dd>
            {e.allowance.closedAt && (
              <>
                <dt>Closed</dt>
                <dd>
                  {when(e.allowance.closedAt)} at payment {e.allowance.closingSeq}
                </dd>
              </>
            )}
            <dt>Phone added</dt>
            <dd>
              {e.allowance.deviceAgeDays === null
                ? "Unknown"
                : `${e.allowance.deviceAgeDays} days ago`}
            </dd>
          </dl>
        </Card>
        <Card className="adm-section">
          <h2 className="adm-h2">Payer</h2>
          <dl className="adm-dl">
            <dt>Account age</dt>
            <dd>{e.payer.accountAgeDays} days</dd>
            <dt>Phones</dt>
            <dd>{e.payer.devices}</dd>
            <dt>Earlier cases</dt>
            <dd>{e.payer.pastCases}</dd>
          </dl>
        </Card>
      </div>

      <Card className="adm-section">
        <h2 className="adm-h2">Payer&apos;s recent activity</h2>
        {e.payer.recent.length === 0 ? (
          <p className="adm-muted">Nothing yet.</p>
        ) : (
          <ul className="adm-activity">
            {e.payer.recent.map((r, i) => (
              <li key={i}>
                <span>{TX_KIND[r.kind] ?? r.kind}</span>
                <span className="adm-num">{formatKobo(r.amountKobo)}</span>
                <span className="adm-muted">{when(r.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="adm-section adm-decide">
        <h2 className="adm-h2">Decision</h2>
        {c.status === "resolved" ? (
          <>
            <p>
              <strong>{c.resolution === "unfreeze" ? "Unfrozen" : "Kept frozen"}</strong>
              {c.resolvedByName && ` by ${c.resolvedByName}`}
              {c.resolvedAt && `, ${when(c.resolvedAt)}`}.
            </p>
            {c.resolutionNote && <p className="adm-muted">“{c.resolutionNote}”</p>}
          </>
        ) : (
          <>
            <label className="w-field">
              <span className="w-field-label">Note (required): why you decided this</span>
              <textarea
                className="w-input adm-note"
                value={note}
                maxLength={NOTE_MAX}
                rows={3}
                onChange={(ev) => setNote(ev.target.value)}
                placeholder="For example: restored her phone from a backup; told her to keep one browser."
              />
            </label>
            {actionError && <Banner tone="danger">{actionError}</Banner>}
            <div className="adm-row">
              <Button
                variant="secondary"
                needsData
                disabled={!noteOk || busy !== null}
                busy={busy === "unfreeze"}
                onClick={() => void decide("unfreeze")}
              >
                Unfreeze
              </Button>
              <Button
                variant="secondary"
                needsData
                disabled={!noteOk || busy !== null}
                busy={busy === "keep_frozen"}
                onClick={() => void decide("keep_frozen")}
              >
                Keep frozen
              </Button>
            </div>
          </>
        )}
      </Card>
    </main>
  );
}
