import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // Same "@/" alias as tsconfig.json, for components that import with it.
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    // e2e/ is Playwright's (pnpm --filter web e2e), not vitest's.
    exclude: [...configDefaults.exclude, "e2e/**"],
  },
});
