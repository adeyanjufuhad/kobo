// WEB-4: the service worker never caches /api/*. Checks the source on every run, and the built
// public/sw.js when a production build is present (`pnpm --filter web build`).
// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const built = join(root, "public", "sw.js");

describe("service worker and /api (WEB-4)", () => {
  it("routes /api/* to NetworkOnly before any caching rule", () => {
    const src = readFileSync(join(root, "app", "sw.ts"), "utf8");
    const rules = src.slice(src.indexOf("runtimeCaching:"));
    const api = rules.indexOf('url.pathname.startsWith("/api/")');
    expect(api).toBeGreaterThan(-1);
    // The /api rule is the first one, and its handler is NetworkOnly.
    expect(rules.indexOf("matcher:")).toBeLessThan(api);
    expect(rules.indexOf("matcher:", rules.indexOf("matcher:") + 1)).toBeGreaterThan(api);
    expect(rules.slice(api, api + 200)).toContain("new NetworkOnly()");
  });

  it("doesn't precache anything under /api", () => {
    const config = readFileSync(join(root, "next.config.ts"), "utf8");
    expect(config).not.toMatch(/additionalPrecacheEntries[^\n]*\/api/);
  });

  it.skipIf(!existsSync(built))("keeps the /api rule in the built sw.js", () => {
    const sw = readFileSync(built, "utf8");
    expect(sw).toContain('startsWith("/api/")');
    expect(sw).not.toMatch(/["']url["']:["']\/api\//);
  });
});
