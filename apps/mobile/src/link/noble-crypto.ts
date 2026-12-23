// The channel's crypto on the phone, whose system has no X25519 for JavaScript. Noble brings that
// and the hashes, and the caller brings what the phone's system does itself.
import type { LinkCrypto } from "@applycalm/core/phone-link/crypto";
import { x25519 } from "@noble/curves/ed25519.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { Redacted } from "effect";

interface PhoneSystem extends Pick<LinkCrypto, "seal" | "open"> {
  readonly randomBytes: (length: number) => Uint8Array;
}

const KEY_BYTES = 32;
/** Noble's words for a point that makes every secret zero. It throws other words for a cut key. */
const ZERO_SECRET = "invalid private or public key received";

const keyPairOf: LinkCrypto["keyPairOf"] = (privateKey) => ({
  publicKey: x25519.getPublicKey(Redacted.value(privateKey)),
  privateKey,
});

export const nobleCrypto = ({ randomBytes, seal, open }: PhoneSystem): LinkCrypto => ({
  newKeyPair: () => keyPairOf(Redacted.make(randomBytes(KEY_BYTES))),
  keyPairOf,
  sharedSecret: (own, theirKey) => {
    try {
      return x25519.getSharedSecret(Redacted.value(own), theirKey);
    } catch (error) {
      if (error instanceof Error && error.message === ZERO_SECRET) return undefined;
      throw error;
    }
  },
  sha256: (data) => sha256(data),
  hmacSha256: (key, data) => hmac(sha256, key, data),
  seal,
  open,
});
