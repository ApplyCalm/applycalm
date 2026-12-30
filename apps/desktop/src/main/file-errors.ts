/** True when a file operation failed because the file is not there. */
export function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** True when a file operation failed because a part of the path is a file, not a folder. */
export function isNotFolder(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOTDIR";
}

/** True when a file operation met a folder where it needs a file. */
export function isFolder(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error.code === "EISDIR" || error.code === "ERR_FS_EISDIR")
  );
}

/** True when a path, or one its links lead to, is longer than the system takes. */
export function isTooLongPath(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENAMETOOLONG";
}

/** True when a path's links lead round to themselves, so it names no file. */
export function isLoop(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ELOOP";
}

/** True when the system refused this person a file operation, as on a folder they cannot read. */
export function isRefused(error: unknown): boolean {
  return (
    error instanceof Error && "code" in error && (error.code === "EACCES" || error.code === "EPERM")
  );
}

/** True when another program holds the file a moment, as a Windows scanner can. */
export function isBusy(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "EBUSY";
}

/** True when a file operation failed for a reason the system gives, such as a missing file. */
export function isFileError(error: unknown): boolean {
  return error instanceof Error && "code" in error && typeof error.code === "string";
}
