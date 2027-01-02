// Finds a provider's command line tool where a person may have it: on the PATH, in the folder the
// vendor's install script uses, or inside the vendor's desktop app. Every root is passed in.
import { execFile } from "node:child_process";
import { accessSync, constants, existsSync, statSync } from "node:fs";
import { dirname, join, posix, win32 } from "node:path";
import { promisify } from "node:util";
import type { FoundIn } from "../shared/providers.ts";
import { isMissing } from "./file-errors.ts";
import { shimProgram, windowsVariable } from "./windows-tools.ts";

const runFile = promisify(execFile);
const VERSION_TIMEOUT_MS = 5000;

/** Where to look. Tests pass temporary folders, so they never see the person's own tools. */
export interface SearchRoots {
  readonly dataHome?: string;
  readonly pathDirs: readonly string[];
  readonly home: string;
  /** The folders that hold desktop apps, such as /Applications and ~/Applications. */
  readonly appDirs: readonly string[];
  readonly platform: NodeJS.Platform;
  /** Windows' own folder for the programs of one person, %LOCALAPPDATA%. */
  readonly localAppData?: string;
  /**
   * The script a test build runs on Windows in place of every vendor's. A Mac takes the test's own
   * curl from its PATH, and PowerShell fetches a script with no program a test could stand in for.
   */
  readonly installStandIn?: string;
}

/**
 * The person's own folders: the PATH the app gives Codex, their home folder and, on a Mac, the
 * application folders. A test build that names a provider root looks only inside it.
 */
export function searchRoots(input: {
  readonly dataHome?: string | undefined;
  readonly path: string;
  readonly home: string;
  readonly providerRoot: string | undefined;
  readonly platform: NodeJS.Platform;
  readonly localAppData?: string | undefined;
}): SearchRoots {
  const { providerRoot: root, platform } = input;
  if (root !== undefined) {
    const appDirs = [join(root, "Applications")];
    const own = { pathDirs: [join(root, "bin")], home: join(root, "home"), appDirs, platform };
    if (platform !== "win32") return own;
    const installStandIn = join(root, "bin", "install.ps1");
    return { ...own, localAppData: join(root, "AppData", "Local"), installStandIn };
  }
  const sep = separatorOn(platform);
  // A folder that is not absolute names one place here and another in the folder a run starts in.
  const pathDirs = input.path
    .split(sep)
    .map((dir) =>
      platform === "win32" && dir.startsWith('"') && dir.endsWith('"') ? dir.slice(1, -1) : dir,
    )
    .filter((dir) => isAbsoluteOn(platform, dir));
  const appDirs = platform === "darwin" ? ["/Applications", join(input.home, "Applications")] : [];
  const { dataHome, localAppData } = input;
  return {
    pathDirs,
    home: input.home,
    appDirs,
    platform,
    ...(dataHome && isAbsoluteOn(platform, dataHome) ? { dataHome } : {}),
    ...(localAppData && isAbsoluteOn(platform, localAppData) ? { localAppData } : {}),
  };
}

/** What stands between two folders of a PATH. */
const separatorOn = (platform: NodeJS.Platform): string =>
  (platform === "win32" ? win32 : posix).delimiter;

export function isAbsoluteOn(platform: NodeJS.Platform, path: string): boolean {
  return (platform === "win32" ? win32 : posix).isAbsolute(path);
}

// A plain copy of the Windows environment loses its case-insensitive lookups.
function variable(env: Readonly<Record<string, string>>, platform: NodeJS.Platform, key: string) {
  if (platform !== "win32") return env[key];
  return windowsVariable(env, key);
}

export const pathOf = (env: Readonly<Record<string, string>>, platform: NodeJS.Platform) =>
  variable(env, platform, "PATH") ?? "";

export const dataHomeOf = (env: Readonly<Record<string, string>>, platform: NodeJS.Platform) =>
  variable(env, platform, "XDG_DATA_HOME");

export const localAppDataOf = (env: Readonly<Record<string, string>>, platform: NodeJS.Platform) =>
  variable(env, platform, "LOCALAPPDATA");

/** Where the app looks for tools, read from the environment it was started with. */
export const environmentRoots = (
  env: Readonly<Record<string, string>>,
  platform: NodeJS.Platform,
  home: string,
  providerRoot: string | undefined,
): SearchRoots =>
  searchRoots({
    dataHome: dataHomeOf(env, platform),
    path: pathOf(env, platform),
    home,
    providerRoot,
    platform,
    localAppData: localAppDataOf(env, platform),
  });

/** How one provider's tool is named and where its vendor puts it. */
export interface ToolSpec {
  readonly binaries: readonly string[];
  /** True when npm's Windows command file can start, as Pi's does through Node. */
  readonly startsCommandFile?: boolean;
  /** Folders under the home folder where the vendor's install script puts the tool. */
  readonly vendorDirs: readonly string[];
  /** Folders under %LOCALAPPDATA% where the vendor's Windows script puts the tool. */
  readonly windowsDirs?: readonly string[];
  /** The vendor's desktop app bundles, by name inside an application folder. */
  readonly desktopApps: readonly string[];
  /** Paths of the tool a desktop app ships, which runs without opening the app's window. */
  readonly desktopClis: (roots: SearchRoots) => readonly string[];
}

export function piInstallation(
  spec: ToolSpec,
  roots: SearchRoots,
  found = findTool(spec, roots, null),
) {
  if (!found) return undefined;
  const path = roots.pathDirs.join(separatorOn(roots.platform));
  if (roots.platform !== "win32" || /\.exe$/iu.test(found.path))
    return { program: found.path, path };
  // npm's .cmd needs a shell. Give Node the package's CLI directly instead.
  const bin = dirname(found.path);
  const cli = join(
    bin,
    "node_modules",
    "@earendil-works",
    "pi-coding-agent",
    "dist",
    "bundle",
    "cli.js",
  );
  const node = firstIn([bin, ...roots.pathDirs], ["node.exe"], roots);
  return node && isRunnable(cli, roots.platform) ? { program: node.path, cli, path } : undefined;
}

export interface Found {
  readonly path: string;
  readonly foundIn: FoundIn;
}

/** True when `candidate` is a file this process may run. */
export function isRunnable(candidate: string, platform: NodeJS.Platform): boolean {
  try {
    if (!statSync(candidate).isFile()) return false;
    accessSync(candidate, platform === "win32" ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function namesOf(spec: ToolSpec, platform: NodeJS.Platform): readonly string[] {
  if (platform !== "win32") return spec.binaries;
  // A .cmd runs only through a shell, which the version check and the runs do not start.
  return spec.binaries.flatMap((name) => [`${name}.exe`, `${name}.cmd`, name]);
}

// The runs start a program and never a shell, so npm's command file gives way to its program.
function startable(path: string, roots: SearchRoots): string {
  const program = roots.platform === "win32" ? shimProgram(path) : undefined;
  return program !== undefined && isRunnable(program, roots.platform) ? program : path;
}

/** The folders the vendor's own install script uses on this system. */
function vendorFolders(spec: ToolSpec, roots: SearchRoots): readonly string[] {
  const { localAppData } = roots;
  const inHome = spec.vendorDirs.map((dir) => join(roots.home, dir));
  if (roots.platform !== "win32" || localAppData === undefined) return inHome;
  return [...(spec.windowsDirs ?? []).map((dir) => join(localAppData, dir)), ...inHome];
}

type Accepts = (path: string) => boolean;

function firstIn(
  dirs: readonly string[],
  names: readonly string[],
  roots: SearchRoots,
  accepts: Accepts = () => true,
) {
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = join(dir, name);
      if (!isRunnable(candidate, roots.platform)) continue;
      const path = startable(candidate, roots);
      if (accepts(path)) return { dir, path };
    }
  }
  return undefined;
}

/** The first `accepts` takes on the PATH, then in the vendor's folder, then in the desktop app. */
function firstOf(spec: ToolSpec, roots: SearchRoots, accepts: Accepts): Found | null {
  const names = namesOf(spec, roots.platform);
  const vendorDirs = vendorFolders(spec, roots);
  const onPath = firstIn(roots.pathDirs, names, roots, accepts);
  if (onPath !== undefined) {
    return { path: onPath.path, foundIn: vendorDirs.includes(onPath.dir) ? "vendor" : "path" };
  }
  const inVendor = firstIn(vendorDirs, names, roots, accepts);
  if (inVendor !== undefined) return { path: inVendor.path, foundIn: "vendor" };
  const inApp = spec.desktopClis(roots).find((path) => isRunnable(path, roots.platform));
  return inApp === undefined ? null : { path: inApp, foundIn: "desktopApp" };
}

const isProgram: Accepts = (path) => path.toLowerCase().endsWith(".exe");

/**
 * The tool at the absolute path the person set, when they set one, and otherwise the first found on the PATH, then in
 * the vendor's folder, then inside the desktop app. A PATH folder that is the vendor's own folder
 * counts as the vendor's. On Windows a command file that nothing here can start, such as one an
 * old install left, counts only when no program is found anywhere. One that can start keeps its
 * place, or another program of the same name would get the tool's API key.
 */
export function findTool(
  spec: ToolSpec,
  roots: SearchRoots,
  configured: string | null,
): Found | null {
  const chosen = configured?.trim() ?? "";
  if (chosen !== "") {
    // Windows starts any other file, such as a .cmd, only through a shell.
    const starts =
      roots.platform !== "win32" || isProgram(chosen) || spec.startsCommandFile === true;
    const absolute = isAbsoluteOn(roots.platform, chosen);
    const runs = starts && absolute && isRunnable(chosen, roots.platform);
    return runs ? { path: chosen, foundIn: "configured" } : null;
  }
  const programsFirst = roots.platform === "win32" && spec.startsCommandFile !== true;
  const program = programsFirst ? firstOf(spec, roots, isProgram) : null;
  return program ?? firstOf(spec, roots, () => true);
}

/** True when one of the vendor's desktop apps is in an application folder. */
export function hasDesktopApp(spec: ToolSpec, roots: SearchRoots): boolean {
  return roots.appDirs.some((dir) => spec.desktopApps.some((app) => existsSync(join(dir, app))));
}

/** The first version number a tool prints, such as 0.174.0 from "codex-cli 0.174.0". */
export function parseToolVersion(printed: string): string {
  return /\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.]+)?/.exec(printed)?.[0] ?? "";
}

export type VersionRead =
  | { readonly kind: "ok"; readonly version: string }
  | { readonly kind: "missing" | "error" };

/** Runs the tool with --version. A tool that is gone is missing; one that fails is an error. */
export async function readToolVersion(
  path: string,
  env: Readonly<Record<string, string>>,
  {
    cli,
    ...how
  }: {
    readonly cli?: string | undefined;
    readonly cwd?: string;
    readonly signal?: AbortSignal;
  } = {},
): Promise<VersionRead> {
  try {
    const { stdout } = await runFile(path, cli ? [cli, "--version"] : ["--version"], {
      ...how,
      env,
      timeout: VERSION_TIMEOUT_MS,
    });
    return { kind: "ok", version: parseToolVersion(stdout) };
  } catch (error) {
    return { kind: isMissing(error) ? "missing" : "error" };
  }
}
