// TASK-04 link preview (WhatsApp / X): confirms Open Graph and Twitter card metadata in source
// and in the built landing HTML (.next/server/app/index.html) when a production build is present.
// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const builtHtml = join(root, ".next", "server", "app", "index.html");

describe("landing link preview tags (TASK-04)", () => {
  it("defines openGraph, twitter and a 1200x630 opengraph-image in source", () => {
    const layout = readFileSync(join(root, "app", "layout.tsx"), "utf8");
    expect(layout).toContain("openGraph:");
    expect(layout).toContain('card: "summary_large_image"');

    const ogImage = readFileSync(join(root, "app", "opengraph-image.tsx"), "utf8");
    expect(ogImage).toMatch(/width:\s*1200/);
    expect(ogImage).toMatch(/height:\s*630/);
  });

  it.skipIf(!existsSync(builtHtml))(
    "emits og:title, og:description, 1200x630 og:image and twitter:card in the built HTML",
    () => {
      const html = readFileSync(builtHtml, "utf8");
      expect(html).toMatch(/<meta[^>]+property="og:title"[^>]+content="[^"]+"/);
      expect(html).toMatch(/<meta[^>]+property="og:description"[^>]+content="[^"]+"/);
      expect(html).toMatch(/<meta[^>]+property="og:image"[^>]+content="[^"]+opengraph-image[^"]*"/);
      expect(html).toMatch(/<meta[^>]+property="og:image:width"[^>]+content="1200"/);
      expect(html).toMatch(/<meta[^>]+property="og:image:height"[^>]+content="630"/);
      expect(html).toMatch(/<meta[^>]+name="twitter:card"[^>]+content="summary_large_image"/);
    },
  );
});
