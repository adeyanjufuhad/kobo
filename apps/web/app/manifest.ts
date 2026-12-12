import type { MetadataRoute } from "next";

// The installed app (TASK-05 §4). Opens straight into the wallet. A manifest can't read CSS
// variables, so the two colours are copied from tokens.css: --green-600 and --paper.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kobo",
    short_name: "Kobo",
    description: "Pay any vendor on campus with no network.",
    id: "/app",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    theme_color: "#0b6e4f",
    background_color: "#f6f9f7",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
