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
  statSync,
  writeFileSync,
} from "node:fs";
import { join, resolve, sep } from "node:path";

const SKIP_DIRS = new Set(["node_modules", "dist", ".git"]);

/** Hashes the packaging config so any fuse, manifest, or builder change triggers a full pack. */
export function stampOf(config: unknown): string {
  return createHash("sha256").update(JSON.stringify(config)).digest("hex");
}

function hashEntry(hash: Hash, entryPath: string): void {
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
      hash.update(`file:${entryPath}\0`);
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
  for (const name of names) hashEntry(hash, join(entryPath, name));
}

/** Hashes file and directory contents under `paths`, ignoring `node_modules`, `dist` and `.git`. */
export function inputsHash(paths: readonly string[]): string {
  const hash = createHash("sha256");
  for (const entryPath of [...new Set(paths)].toSorted()) hashEntry(hash, entryPath);
  return hash.digest("hex");
}

/** True only when base inputs still match `before` and no discovered dependency changed after `buildStartedMs`. */
export function inputsUnchanged(
  before: string,
  baseInputs: readonly string[],
  deps: readonly string[],
  buildStartedMs: number,
): boolean {
  if (inputsHash(baseInputs) !== before) return false;
  return deps.every(
    (dep) => (statSync(dep, { throwIfNoEntry: false })?.mtimeMs ?? Infinity) <= buildStartedMs,
  );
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

function addChunkModules(chunk: unknown, rootPrefix: string, found: Set<string>): void {
  if (typeof chunk !== "object" || chunk === null || !("modules" in chunk)) return;
  const { modules } = chunk;
  if (typeof modules !== "object" || modules === null) return;
  for (const key of Object.keys(modules)) {
    const clean = key.split("?")[0] ?? "";
    if (clean === "" || clean.startsWith("\0")) continue;
    if (!clean.startsWith(rootPrefix) || clean.includes(`${sep}node_modules${sep}`)) continue;
    if (existsSync(clean)) found.add(clean);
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

/** Copies `cacheDir` into `targetDir` when its stamp matches `expected`. */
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

/** Atomically replaces `resourcesApp` from `stage`, clearing `stampFile` first so failures never reuse half-copied files. */
export function syncTestApp(
  stage: string,
  resourcesApp: string,
  stampFile: string,
  stamp: string,
): void {
  rmSync(stampFile, { force: true });
  const next = `${resourcesApp}.next`;
  const prev = `${resourcesApp}.prev`;
  rmSync(next, { recursive: true, force: true });
  rmSync(prev, { recursive: true, force: true });
  try {
    cpSync(stage, next, { recursive: true });
  } catch (error) {
    rmSync(next, { recursive: true, force: true });
    throw error;
  }
  if (existsSync(resourcesApp)) renameSync(resourcesApp, prev);
  renameSync(next, resourcesApp);
  rmSync(prev, { recursive: true, force: true });
  writeFileSync(stampFile, `${stamp}\n`);
}
