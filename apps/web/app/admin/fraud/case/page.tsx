"use client";
// S21 Fraud case: `/admin/fraud/case?id=…` (a query string, so the page stays static).
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "../../../../components/ui/Skeleton";
import { CaseView } from "./CaseView";

function FromQuery() {
  const id = useSearchParams()?.get("id");
  if (!id) {
    return (
      <main className="adm-page">
        <p>
          No case chosen.{" "}
          <Link className="adm-link" href="/admin/fraud">
            See all cases
          </Link>
        </p>
      </main>
    );
  }
  return <CaseView id={id} />;
}

export default function FraudCasePage() {
  return (
    <Suspense fallback={<Skeleton height={200} />}>
      <FromQuery />
    </Suspense>
  );
}
