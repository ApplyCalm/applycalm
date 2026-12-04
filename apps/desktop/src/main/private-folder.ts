import { chmodSync, mkdirSync } from "node:fs";

/**
 * Makes `folder` when it is new, and lets only the person open it, as the error log's folder. Its
 * mode guards every file in it, so a file the umask leaves readable stays the person's.
 */
export function keepPrivate(folder: string): void {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  // mkdir's mode reaches only a folder it makes, so a folder an earlier build made is set here.
  chmodSync(folder, 0o700);
}
