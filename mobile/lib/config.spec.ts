import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("settings of a release build", () => {
  // Expo swaps process.env.EXPO_PUBLIC_NAME for its value. Read any other way it is empty on a phone, and the
  // app closes as soon as it is opened.
  it("are read by their full name", () => {
    const root = path.join(__dirname, "..");
    const wrong = ["app", "components", "lib"]
      .flatMap((folder) => readdirSync(path.join(root, folder), { recursive: true, encoding: "utf8" }).map((file) => path.join(folder, file)))
      .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".spec.ts"))
      .filter((file) => /process\.env\s*(\?\.)?\[|\}\s*=\s*process\.env\b|=\s*process\.env\s*[;,)]/.test(readFileSync(path.join(root, file), "utf8")));
    expect(wrong).toEqual([]);
  });
});
