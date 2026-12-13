// Local development: run the bot with long polling instead of a webhook.
// `pnpm --filter api bot:dev` (needs TELEGRAM_BOT_TOKEN and DATABASE_URL in the root .env).
// Long polling removes the bot's webhook; set it again afterwards (DEPLOY.md §5).
import { getBot } from "./bot";

const bot = getBot();
bot.catch((err) => {
  console.error(`[bot] update ${err.ctx.update.update_id} failed`, err.error);
});
await bot.start({
  onStart: (info) => console.log(`[bot] @${info.username} is listening (long polling)`),
});
