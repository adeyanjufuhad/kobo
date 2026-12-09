// Local dev server on :8787. On Vercel, api/index.ts is the entry instead.
import { serve } from "@hono/node-server";
import { buildApp } from "./app";

const port = 8787;
serve({ fetch: buildApp().fetch, port }, () => {
  console.log(`[api] listening on http://localhost:${port}/v1`);
});
