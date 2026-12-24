import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { builtinCatalogs } from "./builtin-catalog";

const root = join(__dirname, "..");

function files(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });
}

/** Keys written out in `t("key")`, and in the fields that hold a key for later. */
function keysIn(source: string) {
  const found = [...source.matchAll(/\bt\("([\w.]+)"\)/g), ...source.matchAll(/\blabelKey: "([\w.]+)"/g)];
  return found.map((match) => match[1]);
}

const used = new Set(files(root).flatMap((path) => keysIn(readFileSync(path, "utf8"))));

describe("texts of the website", () => {
  it.each(["en", "am"])("has every text it uses in %s", (locale) => {
    expect([...used].filter((key) => !builtinCatalogs[locale][key]).sort()).toEqual([]);
  });
});
