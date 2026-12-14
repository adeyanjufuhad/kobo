// Public contract for the payouts module (docs/david/TASK-05-payouts.md §3).
// Other modules import only from this file, never from schema.ts or service.ts.
import { onPayoutResult } from "../payments";
import { handlePayoutResult } from "./service";

// Wire Novac payout webhooks to handlePayoutResult whenever the payouts module loads.
onPayoutResult(handlePayoutResult);

export { payoutRoutes } from "./routes";
export {
  clearBankCache,
  getPayout,
  handlePayoutResult,
  listBanks,
  listPendingPayouts,
  MIN_PAYOUT_KOBO,
  payoutCheck,
  pollPendingPayouts,
  requestPayout,
  setVendorBank,
} from "./service";
