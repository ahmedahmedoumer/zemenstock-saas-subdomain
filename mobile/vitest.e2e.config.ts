import path from "node:path";
import { defineConfig } from "vitest/config";

/** Runs the app's own store and sync code against a running API and website. */
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  define: { __DEV__: "true" },
  test: { include: ["test/**/*.e2e.ts"], testTimeout: 30_000, hookTimeout: 60_000 },
});
