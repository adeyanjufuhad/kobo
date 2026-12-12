// Public contract for the ledger (TASK-02 §3). TEMPORARY implementation until David's TASK-02
// lands; other modules import only from this file, so swapping it changes nothing for them.
export {
  ensureSystemAccounts,
  getAccountBalance,
  getBalances,
  ledgerCheck,
  LedgerError,
  postJournal,
  systemAccount,
  userAccount,
} from "./service";
export type { AccountKind, JournalKind, Posting, SystemAccountKind } from "./service";
