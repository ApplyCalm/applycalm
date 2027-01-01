// Incremental update helpers for `--test` desktop builds so unchanged Electron binaries and
// renderer bundles are reused.
import { createHash, type Hash } from "node:crypto";
import {
  closeSync,
  constants,
  cpSync,
  existsSync,
  fstatSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve, sep } from "node:path";

const SKIP_DIRS = new Set(["node_modules", "dist", ".git"]);

// Counts on when an older script may have kept a wrong page or app under the same inputs.
const CACHE = "cache 2\0";

function hashEntry(hash: Hash, entryPath: string, withTimes: boolean): void {
  let fd: number;
  try {
    fd = openSync(entryPath, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    hash.update(`missing:${entryPath}\0`);
    return;
  }
  try {
    const stat = fstatSync(fd);
    if (stat.isFile()) {
      hash.update(`file:${entryPath}\0${withTimes ? `${stat.ctimeMs}\0` : ""}`);
      hash.update(readFileSync(fd));
      hash.update("\0");
      return;
    }
    if (!stat.isDirectory()) return;
  } finally {
    closeSync(fd);
  }
  hash.update(`dir:${entryPath}\0`);
  const names = readdirSync(entryPath, { withFileTypes: true })
    .filter((entry) => !SKIP_DIRS.has(entry.name))
    .map((entry) => entry.name)
    .toSorted();
  for (const name of names) hashEntry(hash, join(entryPath, name), withTimes);
}

function hashOf(paths: readonly string[], withTimes: boolean): string {
  const hash = createHash("sha256").update(CACHE);
  for (const entryPath of [...new Set(paths)].toSorted()) hashEntry(hash, entryPath, withTimes);
  return hash.digest("hex");
}

/** Hashes file and directory contents under `paths`, ignoring `node_modules`, `dist` and `.git`. */
export const inputsHash = (paths: readonly string[]): string => hashOf(paths, false);

/**
 * As `inputsHash`, with the time of each file's last change, which no program can set back. A file
 * that was saved and then put back as it was gives another answer, and so does one moved in.
 */
export const stateOf = (paths: readonly string[]): string => hashOf(paths, true);

/**
 * Hashes the packaging config and what is in `folders`, which the pack puts beside the app's code,
 * so any fuse, manifest, builder, notice or script change triggers a full pack.
 */
export const stampOf = (config: unknown, folders: readonly string[]): string =>
  createHash("sha256").update(JSON.stringify(config)).update(inputsHash(folders)).digest("hex");

/** Everything a page may be built from, and its state just before the build. */
interface RendererBuild {
  readonly sources: readonly string[];
  readonly before: string;
}

/**
 * The stamp of the page a build made from `baseInputs` and the discovered `deps`, or undefined when
 * a source changed since it began or a dep lies outside of them. The inputs are read before they
 * are compared, so a save in between leaves no stamp of code the page lacks.
 */
export function rendererStamp(
  { sources, before }: RendererBuild,
  baseInputs: readonly string[],
  deps: readonly string[],
): string | undefined {
  const stamp = inputsHash([...baseInputs, ...deps]);
  if (stateOf(sources) !== before) return undefined;
  const isCompared = (dep: string) =>
    sources.some((source) => dep === source || dep.startsWith(`${source}${sep}`));
  return deps.every(isCompared) ? stamp : undefined;
}

/** Directories and manifests that always invalidate the cached desktop renderer bundle. */
export function rendererBaseInputs(desktop: string, repo: string): string[] {
  return [
    join(desktop, "src", "renderer"),
    join(desktop, "src", "shared"),
    join(desktop, "locales"),
    join(desktop, "vite.config.ts"),
    join(desktop, "package.json"),
    join(repo, "assets"),
    join(repo, "packages", "ui", "src"),
    join(repo, "package.json"),
    ...["browser-engine", "core", "harness-bridge", "resume-engine", "ui"].map((name) =>
      join(repo, "packages", name, "package.json"),
    ),
    join(repo, "packages", "resume-engine", "src"),
    join(repo, "bun.lock"),
  ];
}

/** The base inputs, and the code of the packages the page takes only some files from. */
export const rendererSources = (desktop: string, repo: string): string[] => [
  ...rendererBaseInputs(desktop, repo),
  ...["browser-engine", "core", "harness-bridge"].map((name) =>
    join(repo, "packages", name, "src"),
  ),
];

function addChunkModules(chunk: unknown, rootPrefix: string, found: Set<string>): void {
  if (typeof chunk !== "object" || chunk === null || !("modules" in chunk)) return;
  const { modules } = chunk;
  if (typeof modules !== "object" || modules === null) return;
  for (const key of Object.keys(modules)) {
    const clean = key.split("?")[0] ?? "";
    if (clean === "" || clean.startsWith("\0")) continue;
    if (!clean.startsWith(rootPrefix) || clean.includes(`${sep}node_modules${sep}`)) continue;
    found.add(clean);
  }
}

/** Collects workspace source paths bundled in a Vite/Rolldown build output, outside `node_modules`. */
export function collectWorkspaceDeps(result: unknown, repoRoot: string): string[] {
  const bundles = Array.isArray(result) ? result : [result];
  const rootPrefix = `${resolve(repoRoot)}${sep}`;
  const found = new Set<string>();
  for (const bundle of bundles) {
    if (typeof bundle !== "object" || bundle === null || !("output" in bundle)) continue;
    if (!Array.isArray(bundle.output)) continue;
    for (const item of bundle.output) addChunkModules(item, rootPrefix, found);
  }
  return [...found].toSorted();
}

/** Reads previously recorded workspace dependency paths, or undefined when missing or unreadable. */
export function readCachedDeps(depsFile: string): readonly string[] | undefined {
  if (!existsSync(depsFile)) return undefined;
  try {
    const parsed: unknown = JSON.parse(readFileSync(depsFile, "utf8"));
    if (!Array.isArray(parsed)) return undefined;
    return parsed.every((item): item is string => typeof item === "string") ? parsed : undefined;
  } catch {
    // Corrupt cache metadata triggers a clean rebuild instead of failing the build.
    return undefined;
  }
}

/** True when the unpacked test `.app` or cache dir exists and its stamp matches `expected`. */
export function canReuseTestApp(
  stampFile: string,
  expected: string,
  resourcesApp: string,
): boolean {
  if (!existsSync(stampFile) || !existsSync(resourcesApp)) return false;
  return readFileSync(stampFile, "utf8").trim() === expected;
}

/** A hit replaces the whole of `targetDir` with the cache. A miss leaves it as it is. */
export function reuseCachedDir(
  stampFile: string,
  expected: string,
  cacheDir: string,
  targetDir: string,
): boolean {
  if (!canReuseTestApp(stampFile, expected, cacheDir)) return false;
  rmSync(targetDir, { recursive: true, force: true });
  cpSync(cacheDir, targetDir, { recursive: true });
  return true;
}

/** Moves `next` to `place`. What was there stays when the move fails, and goes when it is done. */
export function putInPlace(next: string, place: string): void {
  const prev = `${place}.prev`;
  rmSync(prev, { recursive: true, force: true });
  const had = existsSync(place);
  if (had) renameSync(place, prev);
  try {
    renameSync(next, place);
  } catch (error) {
    if (had) renameSync(prev, place);
    throw error;
  }
  rmSync(prev, { recursive: true, force: true });
}

/** Atomically replaces `resourcesApp` from `stage`, clearing `stampFile` first so failures never reuse half-copied files. */
export function syncTestApp(
  stage: string,
  resourcesApp: string,
  stampFile: string,
  stamp: string,
): void {
  rmSync(stampFile, { force: true });
  const next = `${resourcesApp}.next`;
  rmSync(next, { recursive: true, force: true });
  try {
    cpSync(stage, next, { recursive: true });
  } catch (error) {
    rmSync(next, { recursive: true, force: true });
    throw error;
  }
  putInPlace(next, resourcesApp);
  writeFileSync(stampFile, `${stamp}\n`);
}
