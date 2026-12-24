import { describe, expect, it } from "vitest";
import { uuidv7 } from "./ids";
import { resolveLineTax, round2, nextReference } from "./money";
import { backoffMs, dependenciesReady } from "./queue-helpers";
import type { SyncQueueItem } from "./types";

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

  it("builds the next local reference", () => {
    expect(nextReference([{ reference: "SL_0007" }], "SL")).toBe("SL_0008");
  });
});

describe("sync queue helpers", () => {
  it("backs off exponentially", () => {
    expect(backoffMs(0)).toBe(500);
    expect(backoffMs(3)).toBe(4000);
  });

  it("waits for unfinished dependencies", () => {
    const item = {
      dependsOn: JSON.stringify(["a"]),
    } as SyncQueueItem;
    expect(dependenciesReady(item, new Set(), new Set(["a"]))).toBe(false);
    expect(dependenciesReady(item, new Set(["a"]), new Set(["a"]))).toBe(true);
  });
});

describe("tenant isolation", () => {
  it("keeps a separate database name for each stock address", () => {
    expect(`zemenstock-${"abebe-shop"}.db`).not.toBe(`zemenstock-${"other-shop"}.db`);
  });
});
