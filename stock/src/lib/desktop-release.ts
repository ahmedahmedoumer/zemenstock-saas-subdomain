import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

/** Files the build of the Windows app makes. Nothing else in the folder can be asked for. */
const RELEASE_FILE = /^(latest\.yml|ZemenStock-Setup-\d+\.\d+\.\d+\.exe(\.blockmap)?)$/;

/** Where the server keeps the installer. It stays outside the web app, so a new web version does not remove it. */
export function releaseFolder() {
  return process.env.DESKTOP_RELEASE_DIR?.trim() || "/var/www/zemenstocks/zemenstock/desktop";
}

export async function releaseFile(name: string, folder = releaseFolder()) {
  if (!RELEASE_FILE.test(name)) return null;
  const file = path.join(/* turbopackIgnore: true */ folder, name);
  const found = await stat(file).catch(() => null);
  return found?.isFile() ? { file, name, size: found.size, changed: found.mtime } : null;
}

/** The installer that latest.yml names, which is written last, so a half-copied one is never offered. */
export async function currentRelease(folder = releaseFolder()) {
  const list = await readdir(/* turbopackIgnore: true */ folder).catch(() => [] as string[]);
  if (!list.includes("latest.yml")) return null;
  const notes = await readFile(path.join(/* turbopackIgnore: true */ folder, "latest.yml"), "utf8").catch(() => "");
  const version = /^version:\s*['"]?(\d+\.\d+\.\d+)['"]?\s*$/m.exec(notes)?.[1];
  if (!version) return null;
  const installer = await releaseFile(`ZemenStock-Setup-${version}.exe`, folder);
  return installer ? { version, ...installer } : null;
}
