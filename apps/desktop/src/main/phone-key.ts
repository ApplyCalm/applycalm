// The computer's own key, by which a paired phone knows it. It is made the first time Phone access
// is turned on, and stays outside the workspace, so no exported copy holds it.
import { readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import type { KeyPair } from "@applycalm/core/phone-link/crypto";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { writePrivateFile } from "@applycalm/core/private-file";
import { Redacted } from "effect";
import { isMissing } from "./file-errors.ts";

export const PHONE_KEY_FILE = "phone-access.key";
const KEY_BYTES = 32;

async function makeKey(file: string): Promise<KeyPair> {
  const made = nodeCrypto.newKeyPair();
  // Written beside its place first, so a crash never leaves half a key there.
  const next = `${file}.next`;
  await writePrivateFile(next, Redacted.value(made.privateKey), { flush: true });
  await rename(next, file);
  return made;
}

/** The key in the app's `data` folder, or undefined before Phone access was ever on. */
export async function keptKey(data: string): Promise<KeyPair | undefined> {
  const file = join(data, PHONE_KEY_FILE);
  let kept: Buffer;
  try {
    kept = await readFile(file);
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
  // A new key would lock out every phone without a word, so the person hears of the old one.
  if (kept.length !== KEY_BYTES) throw new Error(`${file} does not hold a key.`);
  return nodeCrypto.keyPairOf(Redacted.make(new Uint8Array(kept)));
}

/** The key in the app's `data` folder, made when there is none. */
export const computerKey = async (data: string): Promise<KeyPair> =>
  (await keptKey(data)) ?? makeKey(join(data, PHONE_KEY_FILE));
