import { describe, expect, it } from "vitest";
import { createTryLimit } from "./try-limit";

describe("limiting tries", () => {
  it("stops after the limit, per key, until the time is over", () => {
    const tries = createTryLimit(2, 1000);
    expect([tries.allow("a", 0), tries.allow("a", 1), tries.allow("a", 2), tries.allow("b", 2)]).toEqual([true, true, false, true]);
    expect(tries.allow("a", 1000)).toBe(true);
  });

  it("starts again after a right answer", () => {
    const tries = createTryLimit(1, 1000);
    tries.allow("a", 0);
    tries.clear("a");
    expect(tries.allow("a", 1)).toBe(true);
  });
});
