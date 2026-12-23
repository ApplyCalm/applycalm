// What the encrypted channel asks of the machine it runs on. The desktop answers with Node's
// crypto (node-crypto.ts), and the phone brings its own.
import type { Redacted } from "effect";

/** An X25519 key pair, 32 bytes each. The private one prints as `<redacted>`. */
export interface KeyPair {
  readonly publicKey: Uint8Array;
  readonly privateKey: Redacted.Redacted<Uint8Array>;
}

export interface LinkCrypto {
  readonly newKeyPair: () => KeyPair;
  readonly keyPairOf: (privateKey: Redacted.Redacted<Uint8Array>) => KeyPair;
  /** X25519. Undefined when `theirKey` is a point that makes every secret zero (RFC 7748 §6.1). */
  readonly sharedSecret: (
    own: Redacted.Redacted<Uint8Array>,
    theirKey: Uint8Array,
  ) => Uint8Array | undefined;
  readonly sha256: (data: Uint8Array) => Uint8Array;
  readonly hmacSha256: (key: Uint8Array, data: Uint8Array) => Uint8Array;
  /** AES-256-GCM, with its tag of 16 bytes after the ciphertext. The phone's answers later. */
  readonly seal: (key: Uint8Array, sealing: Sealing) => Promise<Uint8Array>;
  /** Undefined when the tag does not fit, and then nothing of what it decrypted may leave. */
  readonly open: (key: Uint8Array, sealing: Sealing) => Promise<Uint8Array | undefined>;
}

/** One use of an AES-256-GCM key. */
export interface Sealing {
  readonly nonce: Uint8Array;
  readonly associated: Uint8Array;
  /** The plaintext to seal, or the ciphertext and its tag to open. */
  readonly data: Uint8Array;
}
