import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const standalone = join(root, ".next", "standalone");
if (!existsSync(standalone)) {
  throw new Error("Run next build before preparing the standalone server.");
}

mkdirSync(join(standalone, ".next", "static"), { recursive: true });
cpSync(join(root, ".next", "static"), join(standalone, ".next", "static"), { recursive: true });
if (existsSync(join(root, "public"))) {
  cpSync(join(root, "public"), join(standalone, "public"), { recursive: true });
}
for (const name of [".env", ".env.production"]) {
  const source = join(root, name);
  if (existsSync(source)) cpSync(source, join(standalone, name));
}
