import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Home from "./page";

afterEach(cleanup);

describe("home page", () => {
  it("renders the Kobo heading", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { level: 1, name: "Kobo" })).toBeDefined();
  });
});
