"use client";
import { Banner } from "../ui/Banner";
import { useWallet } from "./WalletProvider";

/** S19: shown on every screen while the account is paused. */
export function FrozenBanner() {
  const { user } = useWallet();
  if (!user.frozen) return null;
  return (
    <Banner tone="warn">
      Your account is paused while we check a payment. Check Telegram or contact us.
    </Banner>
  );
}
