import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**"],
      exclude: ["src/types.ts", "src/index.ts"],
      thresholds: { lines: 90 },
    },
  },
});
