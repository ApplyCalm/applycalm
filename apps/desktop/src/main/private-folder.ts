import { chmodSync, mkdirSync } from "node:fs";

/** A folder that could not be made, or not made the person's alone, so the app does not use it. */
export class NotPrivate extends Error {
  readonly folder: string;
  constructor(folder: string, cause: unknown) {
    super(`The folder could not be made the person's alone: ${folder}`, { cause });
    this.folder = folder;
  }
}

/**
 * Makes `folder` when it is new, and lets only the person open it, as the error log's folder. Its
 * mode guards every file in it, so a file the umask leaves readable stays the person's.
 */
export function keepPrivate(folder: string): void {
  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    // mkdir's mode reaches only a folder it makes, so a folder an earlier build made is set here.
    chmodSync(folder, 0o700);
  } catch (cause) {
    // The failed start names the folder to the person, which the system's error leaves in a path.
    throw new NotPrivate(folder, cause);
  }
}
