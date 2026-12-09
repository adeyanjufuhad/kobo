// Vercel entry (DEPLOY.md). Habeeb wires the Vercel project to it in his TASK-01.
import { handle } from "hono/vercel";
import { buildApp } from "../src/app";

export default handle(buildApp());
