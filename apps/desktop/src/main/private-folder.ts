import { chmodSync, mkdirSync } from "node:fs";

/** A folder that could not be made, or not made the person's alone, so the app does not use it. */
export class NotPrivate extends Error {
  readonly folder: string;
  /** Whether the folder is there, and only its mode could not be set. */
  readonly made: boolean;
  constructor(folder: string, made: boolean, cause: unknown) {
    super(`The folder could not be ${made ? "made the person's alone" : "made"}: ${folder}`, {
      cause,
    });
    this.folder = folder;
    this.made = made;
  }
}

/**
 * Makes `folder` when it is new, and lets only the person open it, as the error log's folder. Its
 * mode guards every file in it, so a file the umask leaves readable stays the person's. A failure
 * names the folder to the person, which the system's error leaves in a path.
 */
export function keepPrivate(folder: string): void {
  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
  } catch (cause) {
    throw new NotPrivate(folder, false, cause);
  }
  try {
    // mkdir's mode reaches only a folder it makes, so a folder an earlier build made is set here.
    chmodSync(folder, 0o700);
  } catch (cause) {
    throw new NotPrivate(folder, true, cause);
  }
}
