import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LinkedRepos } from "./LinkedRepos";

describe("LinkedRepos", () => {
  it("renders nothing with no repos", () => {
    const { container } = render(<LinkedRepos repos={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is collapsed by default and expands on click", async () => {
    render(<LinkedRepos repos={["a/one", "a/two"]} />);
    const toggle = screen.getByRole("button", { name: /2 repos linked/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("a/one")).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("a/one")).toBeInTheDocument();
    expect(screen.getByText("a/two")).toBeInTheDocument();
  });

  it("uses singular for one repo", () => {
    render(<LinkedRepos repos={["a/one"]} />);
    expect(screen.getByRole("button", { name: /1 repo linked/ })).toBeInTheDocument();
  });

  it("labels each repo with its host, or host unknown", async () => {
    render(<LinkedRepos repos={["a/one", "a/two"]} repoHosts={{ "a/one": "bitbucket" }} />);
    await userEvent.click(screen.getByRole("button", { name: /2 repos linked/ }));
    expect(screen.getByText("Bitbucket")).toBeInTheDocument();
    expect(screen.getByText("host unknown")).toBeInTheDocument();
  });
});
