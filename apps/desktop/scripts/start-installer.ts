// Installs each package made for this computer as a person would, starts it once and checks that
// its first window loads. bun apps/desktop/scripts/start-installer.ts <folder>
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { startOnce } from "./start-check.ts";

type Computer = Readonly<{ platform: NodeJS.Platform; arch: string }>;

const run = (command: string, ...args: string[]) => {
  execFileSync(command, args, { stdio: "inherit" });
};

/** The packages among `names` that `computer` opens. Fails when one it should have is missing. */
export function packagesFor({ platform, arch }: Computer, names: readonly string[]): string[] {
  const endings: Partial<Record<NodeJS.Platform, readonly string[]>> = {
    darwin: [`-mac-${arch}.dmg`, `-mac-${arch}.zip`],
    win32: [".exe"],
    linux: [".deb", ".AppImage"],
  };
  const wanted = endings[platform] ?? [];
  if (wanted.length === 0) throw new Error(`No package is made for ${platform}.`);
  return wanted.map((ending) => {
    const name = names.find((file) => file.endsWith(ending));
    if (name === undefined) throw new Error(`The folder holds no package ending in ${ending}.`);
    return name;
  });
}

function copyFromDiskImage(file: string, folder: string): void {
  const mounted = join(folder, "mounted");
  run("/usr/bin/hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", mounted, file);
  try {
    run("/usr/bin/ditto", join(mounted, "ApplyCalm.app"), join(folder, "ApplyCalm.app"));
  } finally {
    run("/usr/bin/hdiutil", "detach", mounted);
  }
}

/** Installs `file`, using `folder` for what it unpacks, and answers the program to start. */
function install(file: string, folder: string): string {
  if (file.endsWith(".dmg") || file.endsWith(".zip")) {
    if (file.endsWith(".dmg")) copyFromDiskImage(file, folder);
    else run("/usr/bin/ditto", "-x", "-k", file, folder);
    return join(folder, "ApplyCalm.app/Contents/MacOS/ApplyCalm");
  }
  if (file.endsWith(".exe")) {
    run(file, "/S");
    return join(process.env["LOCALAPPDATA"] ?? "", "Programs", "applycalm", "ApplyCalm.exe");
  }
  if (file.endsWith(".deb")) {
    run("sudo", "apt-get", "install", "--yes", file);
    return "/opt/ApplyCalm/applycalm";
  }
  // The app refuses to start where Ubuntu blocks the sandbox of a program that no package
  // installed. The .deb comes first, so it starts with the block on, as on a person's computer.
  run("sudo", "sysctl", "-w", "kernel.apparmor_restrict_unprivileged_userns=0");
  chmodSync(file, 0o755);
  return file;
}

async function check(folder: string): Promise<void> {
  for (const name of packagesFor(process, readdirSync(folder))) {
    const unpacked = mkdtempSync(join(tmpdir(), "applycalm-start-"));
    mkdirSync(join(unpacked, "mounted"));
    try {
      const program = install(resolve(folder, name), unpacked);
      // An AppImage unpacks itself where the runner has no FUSE to mount it with.
      const screen = await startOnce(program, { ...process.env, APPIMAGE_EXTRACT_AND_RUN: "1" });
      console.log(`${name} opened on its ${screen} screen and closed.`);
    } finally {
      rmSync(unpacked, { recursive: true, force: true });
    }
  }
}

if (import.meta.main) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) throw new Error("Name the folder that holds the packages.");
  // It installs the app and opens it on the real data folder, in front of whoever is typing.
  if (!process.env["CI"]) throw new Error("This runs on a build machine only.");
  await check(folder);
}
