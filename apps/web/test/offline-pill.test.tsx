import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflinePillView } from "../components/ui/OfflinePill";

describe("OfflinePill", () => {
  it("is hidden when online", () => {
    const { container } = render(<OfflinePillView online syncing={false} readyKobo={120_000} />);
    expect(container.textContent).toBe("");
  });

  it("shows the money ready when offline with offline money", () => {
    render(<OfflinePillView online={false} syncing={false} readyKobo={120_000} />);
    expect(screen.getByRole("status").textContent).toBe("Offline · ₦1,200 ready");
  });

  it("says just Offline when there's no offline money", () => {
    render(<OfflinePillView online={false} syncing={false} readyKobo={0} />);
    expect(screen.getByRole("status").textContent).toBe("Offline");
  });

  it("says Syncing… while uploading, online or not", () => {
    render(<OfflinePillView online syncing readyKobo={120_000} />);
    expect(screen.getByRole("status").textContent).toBe("Syncing…");
  });
});
