import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Home from "./page";

// jsdom has no layout, observers or canvas. gsap reads matchMedia as soon as it's imported,
// so these stubs are hoisted above the imports.
vi.hoisted(() => {
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  const media = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  });
  Object.assign(globalThis, { IntersectionObserver: Observer, ResizeObserver: Observer });
  window.matchMedia = media as unknown as typeof window.matchMedia;
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});

// The live page's sections, in order (docs/prompts/README.md).
const ANCHORS = ["top", "meet", "how", "features", "pricing", "faq"];

describe("landing page", () => {
  it("has exactly one h1", () => {
    const { container } = render(<Home />);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  });

  it("has every section anchor, in page order", () => {
    const { container } = render(<Home />);
    const ids = [...container.querySelectorAll("section[id]")].map((s) => s.id);
    expect(ids.filter((id) => ANCHORS.includes(id))).toEqual(ANCHORS);
  });

  it("only links to anchors that exist", () => {
    const { container } = render(<Home />);
    const targets = [...container.querySelectorAll<HTMLAnchorElement>("a[href*='#']")]
      .map((a) => a.getAttribute("href")!.split("#")[1])
      .filter((id): id is string => Boolean(id));
    expect(targets.length).toBeGreaterThan(0);
    for (const id of targets) {
      expect(container.querySelector(`#${id}`), `#${id}`).not.toBeNull();
    }
  });

  it("gives every image an alt", () => {
    const { container } = render(<Home />);
    const images = [...container.querySelectorAll("img")];
    expect(images.length).toBeGreaterThan(0);
    for (const img of images) {
      expect(img.hasAttribute("alt"), img.getAttribute("src") ?? "img").toBe(true);
    }
  });

  it("has a skip link to the main content", () => {
    const { container } = render(<Home />);
    expect(container.querySelector("a.skip[href='#main']")).not.toBeNull();
    expect(container.querySelector("main#main")).not.toBeNull();
  });
});
