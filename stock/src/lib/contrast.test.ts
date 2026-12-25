import { expect, it } from "vitest";
import { contrast } from "./contrast";

it("measures how well two colors stand apart", () => {
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
  expect(contrast("#7c5cfc", "#7c5cfc")).toBe(1);
  expect(contrast("#7c5cfc", "#ffffff")).toBeGreaterThan(4);
  expect(contrast("#7c5cfc", "#1e2a4a")).toBeLessThan(4);
});
