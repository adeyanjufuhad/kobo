// ENG-1 and ENG-2: the engine is pure. Fails if any engine source file reaches for
// the network, the DOM, storage, the clock or Math.random.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const engineSrc = join(root, "packages", "engine", "src");

const FORBIDDEN = [
  'from "node:',
  "from 'node:",
  "fetch(",
  "window.",
  "document.",
  "localStorage",
  "indexedDB",
  "Date.now(",
  "Math.random(",
];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const problems = [];
for (const file of walk(engineSrc)) {
  if (!/\.(ts|tsx|js|mjs)$/.test(file)) continue;
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const pattern of FORBIDDEN) {
      if (line.includes(pattern)) {
        problems.push(`${relative(root, file)}:${i + 1}  uses ${pattern.trim()}`);
      }
    }
  });
}

if (problems.length > 0) {
  console.error("Engine purity check failed (RULES.md ENG-1, ENG-2):");
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log("Engine purity check passed.");
