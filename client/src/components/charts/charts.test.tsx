import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { BarChart } from "./BarChart";
import { LineChart } from "./LineChart";

const labels = ["May", "Jun", "Jul", "Aug"];

describe("LineChart", () => {
  it("draws one marker per value and a labelled figure", () => {
    const { container } = render(
      <LineChart title="Test share" labels={labels} series={[{ label: "Test share", values: [0.1, 0.3, 0.4, 0.5], tone: "primary" }]} />
    );
    expect(screen.getByRole("img", { name: "Test share" })).toBeInTheDocument();
    expect(container.querySelectorAll("circle")).toHaveLength(4);
  });

  it("breaks the line at a missing value instead of drawing zero", () => {
    const { container } = render(
      <LineChart title="Hours" labels={[...labels, "Sep"]} series={[{ label: "Hours", values: [10, 11, null, 12, 14], tone: "primary" }]} />
    );
    expect(container.querySelectorAll("circle")).toHaveLength(4);
    expect(container.querySelectorAll("path[data-series='Hours']")).toHaveLength(2);
  });

  it("draws a labelled threshold line", () => {
    render(<LineChart title="Goal 1" labels={labels} threshold={5} series={[{ label: "wrong_layer", values: [22, 21, 10, 14], tone: "primary" }]} />);
    expect(screen.getByText("Target 5")).toBeInTheDocument();
  });

  it("shows a legend only for two or more series, and a table view", () => {
    const { rerender } = render(
      <LineChart title="One" labels={labels} series={[{ label: "A", values: [1, 2, 3, 4], tone: "primary" }]} />
    );
    expect(screen.queryByRole("list", { name: "Legend" })).toBeNull();
    rerender(
      <LineChart title="Two" labels={labels} format={(n) => `${n}%`} series={[
        { label: "A", values: [1, 2, 3, 4], tone: "primary" },
        { label: "B", values: [4, 3, null, 1], tone: "secondary" },
      ]} />
    );
    expect(screen.getByRole("list", { name: "Legend" })).toHaveTextContent("AB");
    expect(screen.getByRole("table")).toHaveTextContent("Jul3%—");
  });
});

describe("BarChart", () => {
  it("draws a bar per non-null value per series", () => {
    const { container } = render(
      <BarChart title="PRs" labels={labels} series={[
        { label: "Opened", values: [30, 10, 12, 17], tone: "primary" },
        { label: "Merged", values: [null, null, 8, 15], tone: "secondary" },
      ]} />
    );
    expect(container.querySelectorAll("rect[data-series]")).toHaveLength(6);
    expect(screen.getByRole("img", { name: "PRs" })).toBeInTheDocument();
  });
});
