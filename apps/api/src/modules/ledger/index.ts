// Public contract for the ledger module (docs/david/TASK-02-ledger.md §3).
// Other modules import only from this file, never from schema.ts or service.ts.
export { ledgerRoutes } from "./routes";
export type { AccountKind, JournalKind, SystemAccountKind, UserAccountKind } from "./schema";
export {
  clearSystemAccountCache,
  createUserAccounts,
  ensureSystemAccounts,
  getAccountBalance,
  getBalances,
  ledgerCheck,
  LedgerError,
  listTransactions,
  postJournal,
  SYSTEM_ACCOUNT_KINDS,
  systemAccount,
  userAccount,
} from "./service";
export type { LedgerErrorCode, Posting } from "./service";
