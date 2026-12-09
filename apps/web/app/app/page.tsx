"use client";

// The wallet is a static client app (WEB-1). For now it only proves the /api rewrite works.
import { HealthResponse } from "@kobo/shared/api";
import { useEffect, useState } from "react";

export default function Wallet() {
  const [status, setStatus] = useState("checking");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/health")
      .then((res) => res.json())
      .then((body: unknown) => {
        if (!cancelled) setStatus(HealthResponse.safeParse(body).success ? "ok" : "unexpected");
      })
      .catch((err: unknown) => {
        console.error("[wallet] health check failed", err);
        if (!cancelled) setStatus("offline");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main>
      <h1>Wallet</h1>
      <p>API: {status}</p>
    </main>
  );
}
