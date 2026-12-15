// Payments module (TASK-03 David): Novac top-ups and webhooks. Other modules use only this file.
// Payouts (TASK-05) calls the client functions from ./novac and registers onPayoutResult.
export {
  getTransfer,
  initiateTransfer,
  listPayoutBanks,
  NovacError,
  novacMode,
  payoutsPaused,
  resolveAccountName,
} from "./novac";
export type { NovacErrorCode, TransferStatus } from "./novac";
export { paymentsRoutes } from "./routes";
export { getOrCreateVirtualAccount, onPayoutResult, replayEvent } from "./service";
export type { PayoutResultHandler, StoredEvent, TopupAccount } from "./service";
