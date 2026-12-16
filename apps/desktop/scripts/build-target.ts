import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Arch, Platform } from "electron-builder";
import { isMissing } from "../src/main/file-errors.ts";

export function buildTarget(args: readonly string[]) {
  const forTests = args.includes("--test");
  const windows = args.includes("--win-x64");
  if (windows && forTests) throw new Error("The Windows alpha cannot include test code.");
  return {
    forTests,
    windows,
    output: windows ? "pack-win-x64" : forTests ? "pack-test" : "pack",
    targets: windows
      ? Platform.WINDOWS.createTarget("zip", Arch.x64)
      : Platform.MAC.createTarget("dir"),
  };
}

class WrongChecksum extends Error {}

export function verifyZip(bytes: Uint8Array, checksum: string): void {
  if (createHash("sha256").update(bytes).digest("hex") !== checksum) {
    throw new WrongChecksum("Windows download failed Electron's SHA-256 checksum.");
  }
}

// A cross-build needs the target's Electron, separate from the one that runs the Mac tests.
export async function windowsElectron(cache: string, version: string, checksum: string) {
  const name = `electron-v${version}-win32-x64.zip`;
  const path = join(cache, name);
  try {
    verifyZip(await readFile(path), checksum);
    return { electronDist: path };
  } catch (error) {
    if (!isMissing(error) && !(error instanceof WrongChecksum)) throw error;
  }

  // Give electron-builder the pinned checksum before it downloads or reuses a cached archive.
  const folder = join(cache, "win32-x64");
  await mkdir(folder, { recursive: true });
  const sums = join(folder, `SHASUMS256.txt-${version}`);
  const temp = `${sums}.${randomUUID()}`;
  try {
    await writeFile(temp, `${checksum} *${name}\n`, { flag: "wx" });
    await rename(temp, sums);
  } finally {
    await rm(temp, { force: true });
  }
  return { electronDownload: { cache: folder } };
}
