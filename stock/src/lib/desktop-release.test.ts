import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { currentRelease, releaseFile } from "./desktop-release";

describe("the Windows app's files", () => {
  let folder: string;
  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "release-"));
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  it("offers nothing before the first build arrives", async () => {
    expect(await currentRelease(folder)).toBeNull();
    expect(await currentRelease(path.join(folder, "missing"))).toBeNull();
  });

  it("offers the version that latest.yml names, once its installer is there", async () => {
    await writeFile(path.join(folder, "ZemenStock-Setup-2.0.0.exe"), "old");
    await writeFile(path.join(folder, "latest.yml"), "version: 2.1.0\npath: ZemenStock-Setup-2.1.0.exe\n");
    expect(await currentRelease(folder)).toBeNull();
    await writeFile(path.join(folder, "ZemenStock-Setup-2.1.0.exe"), "newer");
    expect(await currentRelease(folder)).toMatchObject({ version: "2.1.0", size: 5 });
  });

  it("hands out release files and nothing else", async () => {
    await writeFile(path.join(folder, "latest.yml"), "version: 2.0.0\n");
    await writeFile(path.join(folder, "notes.txt"), "private");
    expect(await releaseFile("latest.yml", folder)).not.toBeNull();
    for (const name of ["notes.txt", "../latest.yml", "..", "", "ZemenStock-Setup-2.0.0.exe/../notes.txt"]) {
      expect(await releaseFile(name, folder), name).toBeNull();
    }
  });
});
