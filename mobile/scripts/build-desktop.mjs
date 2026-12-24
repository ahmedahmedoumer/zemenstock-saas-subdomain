// Builds this app for the Windows program in ../desktop. The flag swaps expo-sqlite for the program's own database.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const done = spawnSync(
  process.execPath,
  [path.join(root, "node_modules/expo/bin/cli"), "export", "--platform", "web", "--clear", "--output-dir", path.join("..", "desktop", "app")],
  { cwd: root, stdio: "inherit", env: { ...process.env, EXPO_PUBLIC_DESKTOP: "1", EXPO_NO_TELEMETRY: "1" } },
);
process.exit(done.status ?? 1);
