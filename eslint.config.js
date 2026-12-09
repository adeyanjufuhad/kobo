import js from "@eslint/js";
import nextVitals from "eslint-config-next/core-web-vitals";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

const WEB_FILES = "apps/web/**/*.{js,jsx,mjs,ts,tsx,mts}";

// eslint-config-next is written for a single app at the repo root; scope it to apps/web.
const nextForWeb = nextVitals.map((config) => ({
  ...config,
  files: config.files ? config.files.map((f) => `apps/web/${f}`) : [WEB_FILES],
  settings: { ...config.settings, next: { rootDir: "apps/web/" } },
}));

export default defineConfig([
  globalIgnores([
    "**/node_modules/**",
    "**/.next/**",
    "**/dist/**",
    "**/coverage/**",
    "**/.vercel/**",
    "**/next-env.d.ts",
    "apps/api/drizzle/**",
    "apps/web/public/**",
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ["**/*.{js,mjs,cjs,ts,mts}"],
    languageOptions: { globals: { ...globals.node } },
  },
  ...nextForWeb,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
]);
