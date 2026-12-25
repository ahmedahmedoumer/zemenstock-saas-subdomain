import { beforeEach, describe, expect, it } from "vitest";
import { useShell } from "./shell";

const shell = () => useShell.getState();

describe("the child tabs of the sidebar", () => {
  beforeEach(() => shell().closeSection());

  it("open on hover and close when the pointer leaves", () => {
    shell().hoverSection("/products");
    expect(shell()).toMatchObject({ section: "/products", pinned: false });
    shell().hoverSection(null);
    expect(shell().section).toBeNull();
  });

  it("stay after a click, and a second click closes them", () => {
    shell().hoverSection("/products");
    shell().clickSection("/products");
    expect(shell()).toMatchObject({ section: "/products", pinned: true });
    shell().clickSection("/products");
    expect(shell().section).toBeNull();
  });

  it("follow the pointer to another section", () => {
    shell().clickSection("/products");
    shell().hoverSection("/sales");
    expect(shell()).toMatchObject({ section: "/sales", pinned: false });
  });

  it("close with the sidebar", () => {
    shell().clickSection("/products");
    shell().toggleSidebar();
    expect(shell()).toMatchObject({ sidebarOpen: false, section: null });
    shell().toggleSidebar();
  });
});
