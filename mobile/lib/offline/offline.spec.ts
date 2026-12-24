import { describe, expect, it } from "vitest";
import { uuidv7 } from "./ids";
import { resolveLineTax, round2 } from "./money";

describe("offline identifiers", () => {
  it("creates time-ordered UUID v7 values", () => {
    const first = uuidv7(1_700_000_000_000);
    const second = uuidv7(1_700_000_000_100);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(first[14]).toBe("7");
    expect(first < second).toBe(true);
  });
});

describe("offline totals", () => {
  it("calculates exclusive tax and payable amounts", () => {
    const line = resolveLineTax({
      qty: 2,
      unitPrice: 10,
      discount: 2,
      productRate: 15,
      productType: "exclusive",
    });
    expect(line.net).toBe(18);
    expect(line.tax).toBe(2.7);
    expect(line.payable).toBe(20.7);
    expect(round2(10.126)).toBe(10.13);
  });
});
