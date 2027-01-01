// What one run of build.ts packs, and the Electron it packs it with.
import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Arch, Platform } from "electron-builder";

const INSTALLERS = {
  "--mac": {
    system: "mac",
    output: "pack-mac",
    targets: Platform.MAC.createTarget(["dmg", "zip"], Arch.arm64, Arch.x64),
  },
  "--win": {
    system: "windows",
    output: "pack-win",
    targets: Platform.WINDOWS.createTarget("nsis", Arch.x64),
  },
  "--linux": {
    system: "linux",
    output: "pack-linux",
    targets: Platform.LINUX.createTarget(["AppImage", "deb"], Arch.x64),
  },
} as const;

type Flag = keyof typeof INSTALLERS;
const isInstaller = (name: string): name is Flag => Object.hasOwn(INSTALLERS, name);

/** The system whose installers a build makes. */
export type Installer = (typeof INSTALLERS)[Flag]["system"];

export interface BuildTarget {
  readonly forTests: boolean;
  /** Absent for a plain app folder for this computer, the quick build of development. */
  readonly installer: Installer | undefined;
  /** The folder under `dist` its code is put together in, which it empties as it starts. */
  readonly stage: string;
  readonly output: string;
  readonly targets: ReturnType<Platform["createTarget"]>;
}

export function buildTarget(args: readonly string[]): BuildTarget {
  const forTests = args.includes("--test");
  const flags = args.filter(isInstaller);
  const unknown = args.find(
    (name) => !isInstaller(name) && name !== "--test" && name !== "--clean",
  );
  if (unknown !== undefined) throw new Error(`The build knows no ${unknown}.`);
  const [flag] = flags;
  if (flag === undefined) {
    const [stage, output] = forTests ? ["app-test", "pack-test"] : ["app", "pack"];
    const targets = Platform.current().createTarget("dir");
    return { forTests, installer: undefined, stage, output, targets };
  }
  if (forTests) throw new Error("An installer cannot include test code.");
  if (flags.length > 1) throw new Error("One build makes the installers of one system.");
  const { system, output, targets } = INSTALLERS[flag];
  return { forTests, installer: system, stage: `app-${system}`, output, targets };
}

/**
 * Has electron-builder download Electron into `cache` and check it against `checksums`, the list
 * in the pinned electron package. Left alone, it takes the list from the download site itself.
 */
export async function pinnedElectron(
  cache: string,
  version: string,
  checksums: Readonly<Record<string, string>>,
) {
  const lines = Object.entries(checksums).map(([name, sum]) => `${sum} *${name}\n`);
  if (lines.length === 0) throw new Error("The electron package lists no checksum.");
  // electron-builder resolves relative paths from the staging folder, not the working folder.
  const folder = resolve(cache);
  await mkdir(folder, { recursive: true });
  const list = join(folder, `SHASUMS256.txt-${version}`);
  const temp = `${list}.${randomUUID()}`;
  try {
    await writeFile(temp, lines.join(""), { flag: "wx" });
    await rename(temp, list);
  } finally {
    await rm(temp, { force: true });
  }
  return { electronDownload: { cache: folder } };
}
