// The channel's crypto on a phone: noble's curve and hashes, and AES-GCM and random bytes of the
// phone's own system.
import type { LinkCrypto } from "@applycalm/core/phone-link/crypto";
import {
  aesDecryptAsync,
  aesEncryptAsync,
  AESEncryptionKey,
  AESSealedData,
  CryptoDigestAlgorithm,
  digest,
  getRandomBytes,
} from "expo-crypto";
import { Redacted } from "effect";
import * as Base64Url from "effect/encoding/Base64Url";
import { nobleCrypto } from "../link/noble-crypto.ts";

const TAG_BYTES = 16;

/** A key of the phone's system. Its type is the plain shape, as the library hands out its base class. */
type SystemKey = Pick<AESEncryptionKey, keyof AESEncryptionKey>;

const systemKey = (key: Uint8Array): Promise<SystemKey> => AESEncryptionKey.import(key);

const seal: LinkCrypto["seal"] = async (key, { nonce, associated, data }) => {
  const sealed = await aesEncryptAsync(data, await systemKey(key), {
    nonce: { bytes: nonce },
    tagLength: TAG_BYTES,
    additionalData: associated,
  });
  return sealed.ciphertext({ includeTag: true });
};

const open: LinkCrypto["open"] = async (key, { nonce, associated, data }) => {
  const own = await systemKey(key);
  const sealed = AESSealedData.fromParts(nonce, data, TAG_BYTES);
  try {
    return await aesDecryptAsync(sealed, own, { additionalData: associated });
  } catch {
    // The key and the parts were taken already, so what fails here is the tag.
    return undefined;
  }
};

export const sha256Of = async (bytes: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, new Uint8Array(bytes)));

/** A key at ApplyCalm's own server: 32 random bytes, as text. */
export const newServerKey = () => Redacted.make(Base64Url.encode(getRandomBytes(32)));

export const phoneCrypto = nobleCrypto({ randomBytes: getRandomBytes, seal, open });
