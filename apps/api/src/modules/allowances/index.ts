// Public contract for allowances (TASK-04 §3). Other modules import only from this file.
export {
  addSettled,
  allowanceCheck,
  closeAllowance,
  currentAllowance,
  getAllowance,
  issueAllowance,
  openAllowanceSummary,
  releaseExpired,
} from "./service";
export type { AllowanceRow, CloseResult, IssueResult } from "./service";
export { allowanceRoutes } from "./routes";
