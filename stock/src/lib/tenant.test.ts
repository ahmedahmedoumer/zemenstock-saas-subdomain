import { describe, expect, it } from "vitest";
import { normalizeSlug, slugFromHost, slugifyStockName, unmangleLocalLabel } from "./tenant";

describe("stock addresses", () => {
  it("reads the stock from its own subdomain only", () => {
    expect(slugFromHost("abebe-shop.zemenstocks.com", "zemenstocks.com")).toBe("abebe-shop");
    expect(slugFromHost("Abebe-Shop.zemenstocks.com:443", "zemenstocks.com")).toBe("abebe-shop");
    expect(slugFromHost("zemenstocks.com", "zemenstocks.com")).toBeNull();
    expect(slugFromHost("a.b.zemenstocks.com", "zemenstocks.com")).toBeNull();
    expect(slugFromHost("abebe-shop.evilzemenstocks.com", "zemenstocks.com")).toBeNull();
  });

  it("never treats a reserved name as a stock", () => {
    for (const name of ["www", "api", "admin"]) expect(slugFromHost(`${name}.zemenstocks.com`, "zemenstocks.com")).toBeNull();
  });

  it("turns a business name into an address", () => {
    expect(slugifyStockName("  Abebe & Sons Café ")).toBe("abebe-sons-cafe");
    expect(normalizeSlug("not ok")).toBeNull();
  });

  it("restores a local address that a preview tool rewrote", () => {
    expect(unmangleLocalLabel("zemen-localhost-3000", "localhost")).toBe("zemen");
    expect(unmangleLocalLabel("zemen-localhost-3000", "zemenstocks.com")).toBe("zemen-localhost-3000");
  });
});
