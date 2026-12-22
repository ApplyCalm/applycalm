// Caches pure binary-level Codex metadata (`--version` and `debug models --bundled`) keyed by
// executable fingerprint so repeated turns skip redundant spawns without serving stale versions.
import { execFile } from "node:child_process";
import { accessSync, constants, realpathSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { promisify } from "node:util";
import { Data, Effect, Schema } from "effect";
import { Catalog } from "./lockdown.ts";

const DEFAULT_TTL_MS = 5 * 60_000;
const MAX_ENTRIES = 16;
const DEFAULT_PATHEXT = ".COM;.EXE;.BAT;.CMD";

function envIgnoreCase(env: Readonly<Record<string, string>>, wanted: string): string {
  const direct = env[wanted];
  if (direct !== undefined) return direct;
  const upper = wanted.toUpperCase();
  for (const [key, value] of Object.entries(env)) {
    if (key.toUpperCase() === upper) return value;
  }
  return "";
}

function statFile(
  path: string,
  platform: NodeJS.Platform,
): { readonly real: string; readonly key: string } | undefined {
  try {
    const real = realpathSync(path);
    const info = statSync(real);
    if (!info.isFile()) return undefined;
    if (platform !== "win32") accessSync(real, constants.X_OK);
    return {
      real,
      key: `${real}\0${String(info.ino)}\0${String(info.size)}\0${String(info.mtimeMs)}`,
    };
  } catch {
    // Any lookup error skips caching so normal execFile failure reporting runs instead of crashing.
    return undefined;
  }
}

function statCandidate(
  base: string,
  env: Readonly<Record<string, string>>,
  platform: NodeJS.Platform,
): string | undefined {
  if (platform !== "win32") return statFile(base, platform)?.key;
  const raw = envIgnoreCase(env, "PATHEXT") || DEFAULT_PATHEXT;
  const exts = raw.split(";").filter((ext) => ext !== "");
  const lowerBase = base.toLowerCase();
  if (exts.some((ext) => lowerBase.endsWith(ext.toLowerCase()))) {
    return statFile(base, platform)?.key;
  }
  const suffixes = [...new Set(exts.flatMap((ext) => [ext.toLowerCase(), ext]))];
  for (const suffix of suffixes) {
    const found = statFile(`${base}${suffix}`, platform);
    if (found !== undefined) return found.key;
  }
  return statFile(base, platform)?.key;
}

function resolveExecutable(
  program: string,
  env: Readonly<Record<string, string>>,
  cwd: string | undefined,
  platform: NodeJS.Platform,
): string | undefined {
  if (program === "") return undefined;
  if (isAbsolute(program)) return statCandidate(program, env, platform);
  if (/[\\/]/.test(program)) {
    return statCandidate(resolve(cwd ?? process.cwd(), program), env, platform);
  }
  const pathValue = envIgnoreCase(env, "PATH");
  const sep = platform === "win32" ? ";" : ":";
  for (const dir of pathValue.split(sep)) {
    if (dir === "") continue;
    const found = statCandidate(resolve(cwd ?? process.cwd(), dir, program), env, platform);
    if (found !== undefined) return found;
  }
  return undefined;
}

/**
 * Fingerprint of the resolved executable plus test-fixture env knobs, or `undefined` when the
 * executable cannot be resolved on disk (which bypasses the cache so normal error paths run).
 */
export function binaryCacheKey(
  program: string,
  env: Readonly<Record<string, string>>,
  cwd?: string,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  const binary = resolveExecutable(program, env, cwd, platform);
  if (binary === undefined) return undefined;
  const overrides = Object.entries(env)
    .filter(([name]) => name.startsWith("APPLYCALM_"))
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${name}=${value}`)
    .join("\0");
  return overrides === "" ? binary : `${binary}\0${overrides}`;
}

export interface BinaryCache<V> {
  readonly get: (key: string) => V | undefined;
  readonly set: (key: string, value: V) => void;
  readonly clear: () => void;
}

const clearers: (() => void)[] = [];

/** Clears every Codex binary metadata cache so Settings refreshes probe live state. */
export function clearBinaryCaches(): void {
  for (const clear of clearers) clear();
}

/** Small bounded TTL cache for parsed outputs of immutable Codex binary commands. */
export function makeBinaryCache<V>(
  ttlMs = DEFAULT_TTL_MS,
  maxEntries = MAX_ENTRIES,
): BinaryCache<V> {
  const entries = new Map<string, { readonly value: V; readonly expiresAt: number }>();
  const clear = () => entries.clear();
  clearers.push(clear);
  return {
    get(key) {
      const hit = entries.get(key);
      if (hit === undefined) return undefined;
      if (Date.now() > hit.expiresAt) {
        entries.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key, value) {
      if (entries.size >= maxEntries && !entries.has(key)) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      entries.set(key, { value, expiresAt: Date.now() + ttlMs });
    },
    clear,
  };
}

/** `codex debug models --bundled` did not run, or printed what ApplyCalm cannot read. */
export class CatalogUnread extends Data.TaggedError("CatalogUnread")<{
  readonly message: string;
}> {}

// How long Codex may take to print its catalog, as long as Settings waits for its whole check.
const CATALOG_MS = 15_000;
const catalogCache = makeBinaryCache<typeof Catalog.Type>();

/**
 * Reads Codex's bundled model catalog, caching the parsed result per binary fingerprint so
 * repeated turns and Settings probes avoid spawning `codex debug models --bundled` again.
 */
export const readBundledCatalog = (
  program: string,
  cwd: string,
  env: Readonly<Record<string, string>>,
) =>
  Effect.gen(function* () {
    const key = binaryCacheKey(program, env, cwd);
    const cached = key === undefined ? undefined : catalogCache.get(key);
    if (cached !== undefined) return cached;
    const printed = yield* Effect.tryPromise({
      try: (signal) =>
        promisify(execFile)(program, ["debug", "models", "--bundled"], {
          cwd,
          env,
          maxBuffer: 64 * 1024 * 1024,
          signal,
        }),
      catch: (error) => new CatalogUnread({ message: String(error) }),
    }).pipe(
      Effect.timeoutOrElse({
        duration: CATALOG_MS,
        orElse: () =>
          Effect.fail(new CatalogUnread({ message: `No catalog in ${String(CATALOG_MS)} ms` })),
      }),
    );
    // Codex's own output, so a newer Codex fails the run as Codex's, never as ApplyCalm's own error.
    const bundled = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Catalog))(
      printed.stdout,
    ).pipe(Effect.mapError((error) => new CatalogUnread({ message: String(error) })));
    if (key !== undefined) catalogCache.set(key, bundled);
    return bundled;
  });
