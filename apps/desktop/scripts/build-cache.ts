// Incremental update helpers for `--test` desktop builds so unchanged Electron binaries are reused.
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";

/** True when the unpacked test `.app` exists and its Electron/version stamp matches `expected`. */
export function canReuseTestApp(
  stampFile: string,
  expected: string,
  resourcesApp: string,
): boolean {
  if (!existsSync(stampFile) || !existsSync(resourcesApp)) return false;
  return readFileSync(stampFile, "utf8").trim() === expected;
}

/** Replaces `resourcesApp` with the freshly staged bundle so stale files never linger. */
export function syncTestApp(stage: string, resourcesApp: string): void {
  rmSync(resourcesApp, { recursive: true, force: true });
  cpSync(stage, resourcesApp, { recursive: true });
}
