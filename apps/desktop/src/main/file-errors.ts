function codeOf(error: unknown) {
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  return typeof code === "string" ? code : undefined;
}

/** True when a file operation failed because the file is not there. */
export function isMissing(error: unknown): boolean {
  return codeOf(error) === "ENOENT";
}

/** True when a file operation failed because a part of the path is a file, not a folder. */
export function isNotFolder(error: unknown): boolean {
  return codeOf(error) === "ENOTDIR";
}

/** True when a file operation met a folder where it needs a file. */
export function isFolder(error: unknown): boolean {
  const code = codeOf(error);
  return code === "EISDIR" || code === "ERR_FS_EISDIR";
}

/** True when a path, or one its links lead to, is longer than the system takes. */
export function isTooLongPath(error: unknown): boolean {
  return codeOf(error) === "ENAMETOOLONG";
}

/** True when a path's links lead round to themselves, so it names no file. */
export function isLoop(error: unknown): boolean {
  return codeOf(error) === "ELOOP";
}

/** True when the system refused this person a file operation, as on a folder they cannot read. */
export function isRefused(error: unknown): boolean {
  const code = codeOf(error);
  return code === "EACCES" || code === "EPERM";
}

/** True when another program holds the file a moment, as a Windows scanner can. */
export function isBusy(error: unknown): boolean {
  return codeOf(error) === "EBUSY";
}

/** True when Windows keeps a file or a folder because a program has it, or a file in it, open. */
export function isHeld(error: unknown): boolean {
  return isBusy(error) || isRefused(error) || codeOf(error) === "ENOTEMPTY";
}

/** True when a file operation failed for a reason the system gives, such as a missing file. */
export function isFileError(error: unknown): boolean {
  return codeOf(error) !== undefined;
}
