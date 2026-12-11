import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Markdown } from "./Markdown";

describe("Markdown", () => {
  it("makes a bare URL a link that opens in a new tab", () => {
    render(<Markdown text="Design: https://claude.ai/artifact/abc-123 for review" />);
    const link = screen.getByRole("link", { name: "https://claude.ai/artifact/abc-123" });
    expect(link).toHaveAttribute("href", "https://claude.ai/artifact/abc-123");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("renders named links, lists, bold and inline code", () => {
    render(<Markdown text={"See [the plan](https://example.com/plan)\n\n- **first** item\n- `code` item"} />);
    expect(screen.getByRole("link", { name: "the plan" })).toHaveAttribute("href", "https://example.com/plan");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("first").tagName).toBe("STRONG");
    expect(screen.getByText("code").tagName).toBe("CODE");
  });

  it("shows raw HTML as text and drops javascript: links", () => {
    const { container } = render(
      <Markdown text={'<img src=x onerror="alert(1)"> [click](javascript:alert(1))'} />
    );
    expect(container.querySelector("img")).toBeNull();
    const link = screen.getByText("click").closest("a");
    expect(link?.getAttribute("href") ?? "").not.toContain("javascript");
  });
});
