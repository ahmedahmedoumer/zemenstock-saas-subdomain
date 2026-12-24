export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertStockProductionConfig } = await import("./lib/production");
    assertStockProductionConfig();
    const { ensureAdmin } = await import("./lib/auth");
    await ensureAdmin();
  }
}
