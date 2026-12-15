// Every variable in .env.example. Optional for now; each owner tightens theirs when
// their module needs it (e.g. DATABASE_URL becomes required with the first table).
import { z } from "zod";

const flag = z.enum(["0", "1"]).optional();

export const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).optional(),

  DATABASE_URL: z.string().optional(),
  TEST_DATABASE_URL: z.string().optional(),

  API_URL: z.string().optional(),
  WEB_URL: z.string().optional(),
  JWT_SECRET: z.string().optional(),

  ISSUER_PRIVATE_KEY: z.string().optional(),
  NEXT_PUBLIC_ISSUER_PUBLIC_KEY: z.string().optional(),

  NOVAC_PUBLIC_KEY: z.string().optional(),
  NOVAC_SECRET_KEY: z.string().optional(),
  NOVAC_WEBHOOK_SECRET: z.string().optional(),
  NOVAC_BASE_URL: z.string().optional(),
  LIVE_PAYOUTS: flag,

  GROQ_API_KEY: z.string().optional(),
  AI_MODEL_CHAT: z.string().optional(),
  AI_MODEL_FRAUD: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  AI_DAILY_MESSAGE_LIMIT: z.coerce.number().int().positive().optional(),

  CRON_SECRET: z.string().optional(),

  DEMO_SEED: flag,
  DEMO_PIN: z.string().optional(),
  NEXT_PUBLIC_DEMO: flag,
  NEXT_PUBLIC_MOCK_API: flag,

  VERCEL_GIT_COMMIT_SHA: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

// Refuses to boot with a malformed value (DEPLOY.md). Empty strings count as unset.
const raw = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== undefined && value !== ""),
);
export const env: Env = EnvSchema.parse(raw);
