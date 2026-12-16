import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Arch, Platform } from "electron-builder";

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

export function verifyZip(bytes: Uint8Array, checksum: string): void {
  if (createHash("sha256").update(bytes).digest("hex") !== checksum) {
    throw new Error("Windows download failed Electron's SHA-256 checksum.");
  }
}

// A cross-build needs the target's Electron, separate from the one that runs the Mac tests.
export async function windowsElectron(cache: string, version: string, checksum: string) {
  const name = `electron-v${version}-win32-x64.zip`;
  const path = join(cache, name);
  if (existsSync(path)) {
    verifyZip(readFileSync(path), checksum);
    return path;
  }
  const response = await fetch(
    `https://github.com/electron/electron/releases/download/v${version}/${name}`,
  );
  if (!response.ok) throw new Error(`Could not download ${name} (HTTP ${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  verifyZip(bytes, checksum);
  mkdirSync(cache, { recursive: true });
  writeFileSync(path, bytes, { flag: "wx" });
  return path;
}
