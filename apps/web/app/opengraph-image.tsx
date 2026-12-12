import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// The picture WhatsApp, X and others show when someone shares the link. Drawn once at build time.
export const alt = "Kobo: pay without data. Even in a dead zone.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const root = process.cwd();

/** The image renderer can't use var(), so read the colours straight from app/tokens.css (UI-6). */
async function tokens() {
  const css = await readFile(join(root, "app/tokens.css"), "utf8");
  return (name: string) => {
    const match = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{3,8})\\b`).exec(css);
    if (!match) throw new Error(`Token ${name} not found in app/tokens.css`);
    return match[1]!;
  };
}

async function dataUrl(path: string) {
  return `data:image/png;base64,${(await readFile(join(root, path))).toString("base64")}`;
}

export default async function OpengraphImage() {
  const [token, satoshi, logo, coin, coinSide] = await Promise.all([
    tokens(),
    readFile(join(root, "app/fonts/Satoshi-Bold.woff")),
    dataUrl("public/brand/kobo-logo.png"),
    dataUrl("public/images/coins/coin-1.png"),
    dataUrl("public/images/coins/coin-3.png"),
  ]);

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        fontFamily: "Satoshi",
        color: token("--white"),
        background: `linear-gradient(180deg, ${token("--sky-0")} 0%, ${token("--sky-1")} 45%, ${token("--sky-2")} 100%)`,
        position: "relative",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- rendered by next/og, not the browser */}
      <img
        src={coin}
        width={230}
        height={230}
        alt=""
        style={{ position: "absolute", right: 90, top: 150, transform: "rotate(-12deg)" }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- rendered by next/og, not the browser */}
      <img
        src={coinSide}
        width={120}
        height={120}
        alt=""
        style={{ position: "absolute", right: 330, top: 70, transform: "rotate(18deg)" }}
      />

      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- rendered by next/og, not the browser */}
        <img src={logo} width={64} height={64} alt="" />
        <span style={{ fontSize: 44, letterSpacing: "-0.02em" }}>Kobo</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column" }}>
        <span style={{ fontSize: 92, lineHeight: 1.02, letterSpacing: "-0.035em" }}>
          Pay without data.
        </span>
        <span
          style={{
            fontSize: 92,
            lineHeight: 1.02,
            letterSpacing: "-0.035em",
            color: token("--gold-50"),
          }}
        >
          Even in a dead zone.
        </span>
        <span style={{ marginTop: 28, fontSize: 32, color: token("--green-50"), maxWidth: 760 }}>
          Pay any vendor on campus with no network. It settles when you&apos;re back online.
        </span>
      </div>
    </div>,
    { ...size, fonts: [{ name: "Satoshi", data: satoshi, weight: 700, style: "normal" }] },
  );
}
