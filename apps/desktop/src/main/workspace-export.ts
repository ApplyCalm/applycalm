// Safe workspace backup export into a user-chosen folder (PRD §5; T3_FEATURES §11).
import { cp, mkdir } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import { DATABASE_FILE } from "@applycalm/core/storage";

/** True when `candidate` is equal to `base` or sits inside it. */
function isSameOrInside(base: string, candidate: string): boolean {
  const rel = relative(resolve(base), resolve(candidate));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

const pad = (value: number) => String(value).padStart(2, "0");

function stamp(now: Date): string {
  return [
    now.getUTCFullYear(),
    pad(now.getUTCMonth() + 1),
    pad(now.getUTCDate()),
    "-",
    pad(now.getUTCHours()),
    pad(now.getUTCMinutes()),
    pad(now.getUTCSeconds()),
  ].join("");
}

/**
 * Copies the workspace folder into a timestamped subfolder of `destinationFolder`, refusing to
 * write inside the workspace itself and skipping in-progress temporary download directories.
 * When `backupDb` is provided, SQLite writes an atomic backup instead of copying live WAL files.
 */
export async function exportWorkspace(
  workspaceFolder: string,
  destinationFolder: string,
  options: {
    readonly now?: Date;
    readonly backupDb?: (targetFile: string) => Promise<void>;
  } = {},
): Promise<string> {
  if (isSameOrInside(workspaceFolder, destinationFolder)) {
    throw new Error("Choose a folder outside the ApplyCalm workspace.");
  }
  const target = join(
    resolve(destinationFolder),
    `applycalm-workspace-${stamp(options.now ?? new Date())}`,
  );
  await mkdir(target, { recursive: true, mode: 0o700 });
  const root = resolve(workspaceFolder);
  const downloading = resolve(root, "downloading");
  const liveDbFiles = new Set([
    resolve(root, DATABASE_FILE),
    resolve(root, `${DATABASE_FILE}-wal`),
    resolve(root, `${DATABASE_FILE}-shm`),
  ]);
  await cp(root, target, {
    recursive: true,
    filter: (source) => {
      const full = resolve(source);
      if (isSameOrInside(downloading, full)) return false;
      if (options.backupDb !== undefined && liveDbFiles.has(full)) return false;
      return true;
    },
  });
  if (options.backupDb !== undefined) await options.backupDb(join(target, DATABASE_FILE));
  return target;
}
