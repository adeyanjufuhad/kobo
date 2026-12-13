// Vercel entry (DEPLOY.md §1): a Node (req, res) handler around the Hono app. Bundled by
// scripts/build-vercel.mjs into .vercel/output and deployed with `vercel deploy --prebuilt`.
import { getRequestListener } from "@hono/node-server";
import { buildApp } from "../src/app";

export default getRequestListener(buildApp().fetch);
