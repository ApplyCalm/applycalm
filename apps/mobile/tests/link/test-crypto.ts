// The phone's crypto with Node's AES-GCM and random bytes in place of the phone's own, which only
// a phone has. A run on a simulator checks those two against the computer.
import { randomBytes } from "node:crypto";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { nobleCrypto } from "../../src/link/noble-crypto.ts";

export const testDigest = async (bytes: Uint8Array): Promise<Uint8Array> =>
  nodeCrypto.sha256(bytes);

export const testCrypto = nobleCrypto({
  randomBytes,
  seal: nodeCrypto.seal,
  open: nodeCrypto.open,
});
