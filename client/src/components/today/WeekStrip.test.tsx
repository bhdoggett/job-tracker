import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WeekStrip } from "./WeekStrip";

const days = [
  { date: "2026-11-30", minutes: 360 },
  { date: "2026-12-01", minutes: 330 },
  { date: "2026-12-02", minutes: 0 },
  { date: "2026-12-03", minutes: 0 },
  { date: "2026-12-04", minutes: 0 },
];

function setup(today = "2026-12-03") {
  const handlers = { onSelect: vi.fn(), onPrevWeek: vi.fn(), onNextWeek: vi.fn() };
  render(<WeekStrip days={days} today={today} selected="2026-12-03" {...handlers} />);
  return handlers;
}

describe("WeekStrip", () => {
  it("renders five days with hours", () => {
    setup();
    expect(screen.getByRole("button", { name: "Mon 30, 6 hours" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tue 1, 5.5 hours" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /hours/ })).toHaveLength(5);
  });

  it("shows quarter hours exactly", () => {
    render(
      <WeekStrip days={[{ date: "2026-12-02", minutes: 15 }]} today="2026-12-04" selected="2026-12-02"
        onSelect={vi.fn()} onPrevWeek={vi.fn()} onNextWeek={vi.fn()} />
    );
    expect(screen.getByRole("button", { name: "Wed 2, 0.25 hours" })).toHaveTextContent("0.25");
  });

  it("marks past and today days with no time as missing, not future ones", () => {
    setup("2026-12-03");
    expect(screen.getByRole("button", { name: /^Wed 2/ })).toHaveAttribute("data-missing", "true");
    expect(screen.getByRole("button", { name: /^Thu 3/ })).toHaveAttribute("data-missing", "true");
    expect(screen.getByRole("button", { name: /^Fri 4/ })).not.toHaveAttribute("data-missing");
    expect(screen.getByRole("button", { name: /^Mon 30/ })).not.toHaveAttribute("data-missing");
  });

  it("shows the selected day as pressed and selects on click", async () => {
    const h = setup();
    expect(screen.getByRole("button", { name: /^Thu 3/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: /^Wed 2/ }));
    expect(h.onSelect).toHaveBeenCalledWith("2026-12-02");
  });

  it("steps weeks", async () => {
    const h = setup();
    await userEvent.click(screen.getByRole("button", { name: "Previous week" }));
    await userEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(h.onPrevWeek).toHaveBeenCalled();
    expect(h.onNextWeek).toHaveBeenCalled();
  });

  it("shows weekend days, never flagged missing", () => {
    render(
      <WeekStrip
        days={[{ date: "2026-11-28", minutes: 0 }, { date: "2026-11-29", minutes: 60 }].map((d) => d)}
        today="2026-12-04" selected="2026-12-04"
        onSelect={vi.fn()} onPrevWeek={vi.fn()} onNextWeek={vi.fn()} />
    );
    const sat = screen.getByRole("button", { name: "Sat 28, 0 hours" });
    expect(sat).not.toHaveAttribute("data-missing");
    expect(sat).toHaveAttribute("data-weekend", "true");
  });
});
