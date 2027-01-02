// Whether this build may open the browser's sign-ins. Chromium deletes each one it cannot read,
// and only a build that encrypts them reads those such a build kept (docs/RELEASING.md).
import { statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The file that says a build has encrypted the sign-ins in this data folder. */
export const ENCRYPTED_MARK = "sign-ins-encrypted";

export class SignInsEncrypted extends Error {
  constructor(folder: string) {
    super(`Another build encrypted the sign-ins in ${folder}, and this build would delete them`);
  }
}

/**
 * Notes in `folder` that this build encrypts, or stops one that does not. It runs before the
 * browser opens its profile. A Mac and a Windows PC have both kinds of build.
 */
export function keepSignIns(
  folder: string,
  { platform, encrypts }: Readonly<{ platform: NodeJS.Platform; encrypts: boolean }>,
): void {
  if (platform !== "darwin" && platform !== "win32") return;
  const mark = join(folder, ENCRYPTED_MARK);
  // On the disk before the first sign-in is encrypted, whatever ends the app next.
  if (encrypts) writeFileSync(mark, "", { flag: "a", mode: 0o600, flush: true });
  else if (statSync(mark, { throwIfNoEntry: false }) !== undefined)
    throw new SignInsEncrypted(folder);
}
