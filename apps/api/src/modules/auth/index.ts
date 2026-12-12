// Public contract for the auth module (docs/david/TASK-01-db-and-auth.md §4).
// Other modules import only from this file, never from schema.ts or service.ts.
export { rateLimit, rejectFrozen, requireAuth, requireRole } from "./middleware";
export { authRoutes } from "./routes";
export {
  freezeUser,
  getBankDetails,
  getDevice,
  getUser,
  getUserByTelegramChat,
  recordSync,
  setBankDetails,
  setTelegramChat,
  unfreezeUser,
} from "./service";
export type { BankDetails, DeviceRecord } from "./service";
