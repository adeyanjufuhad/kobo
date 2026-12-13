"use client";
// /admin goes to the fraud cases (S20).
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function AdminHome() {
  const router = useRouter();
  useEffect(() => router.replace("/admin/fraud"), [router]);
  return null;
}
