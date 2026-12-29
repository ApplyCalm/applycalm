// Installs each package made for this computer as a person would, starts it once and checks that
// its first window loads. bun apps/desktop/scripts/start-installer.ts <folder>
// On a Mac the app stays in the background and keeps its data in a folder that is removed after.
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { startOnce } from "./start-check.ts";

type Computer = Readonly<{ platform: NodeJS.Platform; arch: string }>;

const run = (command: string, ...args: string[]) => {
  execFileSync(command, args, { stdio: "inherit" });
};

/**
 * The packages among `names` that `computer` opens. Fails when one it should have is missing. A
 * Mac with Apple silicon opens the Intel ones too, through Rosetta.
 */
export function packagesFor({ platform, arch }: Computer, names: readonly string[]): string[] {
  const processors = arch === "arm64" ? ["arm64", "x64"] : [arch];
  const endings: Partial<Record<NodeJS.Platform, readonly string[]>> = {
    darwin: processors.flatMap((name) => [`-mac-${name}.dmg`, `-mac-${name}.zip`]),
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

/**
 * Marks the unpacked `app` as one that never comes to the front, since whoever sits at the Mac is
 * typing. The mark breaks the app's signature, so this copy gets a new one.
 */
function keepInBackground(app: string): void {
  const info = join(app, "Contents", "Info.plist");
  run("/usr/bin/plutil", "-insert", "LSBackgroundOnly", "-bool", "true", info);
  run("/usr/bin/codesign", "--force", "--sign", "-", app);
}

const MARKER = Buffer.from([0x41, 0x49, 0x02]);
const MARKER_AT = 8;

/**
 * Copies the AppImage `file` to `copy` without the three bytes that mark it as one. Linux on a Mac
 * translates Intel programs, and it does not know a program that carries them.
 */
export function copyWithoutMarker(file: string, copy: string): void {
  const bytes = readFileSync(file);
  if (!bytes.subarray(MARKER_AT, MARKER_AT + MARKER.length).equals(MARKER))
    throw new Error(`${file} is no AppImage.`);
  writeFileSync(copy, bytes.fill(0, MARKER_AT, MARKER_AT + MARKER.length));
  chmodSync(copy, 0o755);
}

const USERNS_BLOCK = "/proc/sys/kernel/apparmor_restrict_unprivileged_userns";

/** Installs `file`, using `folder` for what it unpacks, and answers the program to start. */
function install(file: string, folder: string): string {
  if (file.endsWith(".dmg") || file.endsWith(".zip")) {
    if (file.endsWith(".dmg")) copyFromDiskImage(file, folder);
    else run("/usr/bin/ditto", "-x", "-k", file, folder);
    const app = join(folder, "ApplyCalm.app");
    keepInBackground(app);
    return join(app, "Contents/MacOS/ApplyCalm");
  }
  if (file.endsWith(".exe")) {
    run(file, "/S");
    return join(process.env["LOCALAPPDATA"] ?? "", "Programs", "applycalm", "ApplyCalm.exe");
  }
  if (file.endsWith(".deb")) {
    run("sudo", "apt-get", "update");
    run("sudo", "apt-get", "install", "--yes", file);
    return "/opt/ApplyCalm/applycalm";
  }
  // The app refuses to start where Ubuntu blocks the sandbox of a program that no package
  // installed. The .deb comes first, so it starts with the block on, as on a person's computer.
  if (existsSync(USERNS_BLOCK))
    run("sudo", "sysctl", "-w", "kernel.apparmor_restrict_unprivileged_userns=0");
  const copy = join(folder, "ApplyCalm.AppImage");
  copyWithoutMarker(file, copy);
  return copy;
}

/**
 * What a Mac app starts with: `home` as the person's folder and none of their variables, so it finds
 * no real data and no sign-in kept in a file. It can still find the AI tools installed on the Mac.
 */
export const macVariables = (home: string): NodeJS.ProcessEnv => ({
  HOME: home,
  CFFIXED_USER_HOME: home,
  PATH: "/usr/bin:/bin",
  TMPDIR: tmpdir(),
});

function variablesOf(home: string): NodeJS.ProcessEnv {
  if (process.platform !== "darwin")
    // An AppImage unpacks itself where the system has no FUSE to mount it with.
    return { ...process.env, APPIMAGE_EXTRACT_AND_RUN: "1" };
  mkdirSync(join(home, "Library", "Application Support"), { recursive: true });
  return macVariables(home);
}

async function check(folder: string): Promise<void> {
  for (const name of packagesFor(process, readdirSync(folder))) {
    const unpacked = mkdtempSync(join(tmpdir(), "applycalm-start-"));
    mkdirSync(join(unpacked, "mounted"));
    try {
      const program = install(resolve(folder, name), unpacked);
      const screen = await startOnce(program, variablesOf(join(unpacked, "home")));
      console.log(`${name} opened on its ${screen} screen and closed.`);
    } finally {
      rmSync(unpacked, { recursive: true, force: true });
    }
  }
}

if (import.meta.main) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) throw new Error("Name the folder that holds the packages.");
  // Windows and Linux install the app for real and open it on the real data folder.
  if (process.platform !== "darwin" && !process.env["CI"])
    throw new Error("This runs on a build machine or in a container only.");
  await check(folder);
}
