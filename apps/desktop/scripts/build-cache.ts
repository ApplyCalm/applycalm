// Incremental update helpers for `--test` desktop builds so unchanged Electron binaries are reused.
import { createHash } from "node:crypto";
import { cpSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

/** Hashes the packaging config so any fuse, manifest, or builder change triggers a full pack. */
export function stampOf(config: unknown): string {
  return createHash("sha256").update(JSON.stringify(config)).digest("hex");
}

/** True when the unpacked test `.app` exists and its packaging stamp matches `expected`. */
export function canReuseTestApp(
  stampFile: string,
  expected: string,
  resourcesApp: string,
): boolean {
  if (!existsSync(stampFile) || !existsSync(resourcesApp)) return false;
  return readFileSync(stampFile, "utf8").trim() === expected;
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
