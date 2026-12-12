// Shared Hono environment type for all API route modules.
// `c.var.user` is populated by `requireAuth` in `modules/auth/middleware.ts`.
import type { Role } from "@kobo/shared/api";

export interface AuthUser {
  id: string;
  role: Role;
  frozen: boolean;
}

export interface AppEnv {
  Variables: {
    user: AuthUser;
  };
}
