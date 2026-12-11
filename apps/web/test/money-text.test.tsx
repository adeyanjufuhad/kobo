import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MoneyText } from "../components/ui/MoneyText";

describe("MoneyText", () => {
  it("formats integer kobo as naira", () => {
    render(<MoneyText kobo={125_000} />);
    expect(screen.getByText("₦1,250")).toBeTruthy();
  });

  it("shows kobo when there are any", () => {
    render(<MoneyText kobo={125_050} />);
    expect(screen.getByText("₦1,250.50")).toBeTruthy();
  });

  it("never wraps", () => {
    render(<MoneyText kobo={20_000_000} size="huge" />);
    const el = screen.getByText("₦200,000");
    expect(el.style.whiteSpace).toBe("nowrap");
    expect(el.className).toContain("ui-money--huge");
  });
});
