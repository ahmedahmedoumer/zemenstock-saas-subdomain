export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertStockProductionConfig } = await import("./lib/production");
    assertStockProductionConfig();
    const { ensureAdmin } = await import("./lib/auth");
    await ensureAdmin();
    // Not waited for: filling it needs the API, which may still be starting.
    const { ensureDemoStock } = await import("./lib/demo-stock");
    void ensureDemoStock();
  }
}
