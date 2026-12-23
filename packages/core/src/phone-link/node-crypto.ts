// The channel's crypto on the desktop, from Node alone. The phone never loads this file.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
} from "node:crypto";
import { Redacted } from "effect";
import type { LinkCrypto } from "./crypto.ts";

const X25519 = { asymmetricKeyType: "x25519" } as const;
const CIPHER = "aes-256-gcm";
const TAG = { authTagLength: 16 };

const privateOf = (key: Redacted.Redacted<Uint8Array>) =>
  createPrivateKey({ ...X25519, format: "raw-private", key: Buffer.from(Redacted.value(key)) });

const isZeroSecret = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ERR_OSSL_EVP_INVALID_PEER_KEY";

export const nodeCrypto: LinkCrypto = {
  newKeyPair: () => {
    const made = generateKeyPairSync("x25519", {
      publicKeyEncoding: { format: "raw-public" },
      privateKeyEncoding: { format: "raw-private" },
    });
    return { publicKey: made.publicKey, privateKey: Redacted.make(made.privateKey) };
  },
  keyPairOf: (privateKey) => ({
    publicKey: createPublicKey(privateOf(privateKey)).export({ format: "raw-public" }),
    privateKey,
  }),
  sharedSecret: (own, theirKey) => {
    const key = Buffer.from(theirKey);
    const publicKey = createPublicKey({ ...X25519, format: "raw-public", key });
    try {
      return diffieHellman({ privateKey: privateOf(own), publicKey });
    } catch (error) {
      if (isZeroSecret(error)) return undefined;
      throw error;
    }
  },
  sha256: (data) => createHash("sha256").update(data).digest(),
  hmacSha256: (key, data) => createHmac("sha256", key).update(data).digest(),
  seal: async (key, { nonce, associated, data }) => {
    const cipher = createCipheriv(CIPHER, key, nonce, TAG).setAAD(associated);
    return Buffer.concat([cipher.update(data), cipher.final(), cipher.getAuthTag()]);
  },
  open: async (key, { nonce, associated, data }) => {
    const end = data.length - TAG.authTagLength;
    const decipher = createDecipheriv(CIPHER, key, nonce, TAG)
      .setAAD(associated)
      .setAuthTag(data.subarray(end));
    const opened = decipher.update(data.subarray(0, end));
    try {
      return Buffer.concat([opened, decipher.final()]);
    } catch {
      // In GCM `final` checks the tag and does nothing else, so this is the only way it fails.
      return undefined;
    }
  },
};
