// Noise_IK_25519_AESGCM_SHA256 as https://noiseprotocol.org/noise.html (revision 34) writes it.
// The names and the numbered sections are the specification's, so the two can be read together.
import type { KeyPair, LinkCrypto } from "./crypto.ts";
import { LinkRefused } from "./refused.ts";

const PROTOCOL_NAME = "Noise_IK_25519_AESGCM_SHA256";
const KEY_BYTES = 32;
/** What sealing adds to a message. */
export const TAG_BYTES = 16;
/** The longest message Noise allows, the tag counted (§3). */
export const NOISE_MESSAGE_MAX = 65_535;
/**
 * How many messages one key may seal. RFC 8446 §5.5 stops an AES-GCM key at 2^24.5 records of
 * 2^14 bytes, and a Noise message holds up to 2^16. The next connection has new keys.
 */
export const MAX_MESSAGES = 2 ** 22;

export const NOTHING = new Uint8Array();

export function join(...parts: readonly Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

/** §5.1. Each message takes the next counter, so one sent again or out of its turn never opens. */
export class CipherState {
  readonly #crypto: LinkCrypto;
  readonly #key: Uint8Array;
  #n: number;

  constructor(crypto: LinkCrypto, key: Uint8Array, n = 0) {
    this.#crypto = crypto;
    this.#key = key;
    this.#n = n;
  }

  // Taken before anything waits, so two messages sealed at once never share a counter.
  #nextNonce(): Uint8Array {
    if (this.#n >= MAX_MESSAGES) throw new LinkRefused({ why: "usedUp" });
    // §12.4: 32 bits of zeros, then the counter in 64 bits, whose upper half stays zero here.
    const nonce = new Uint8Array(12);
    new DataView(nonce.buffer).setUint32(8, this.#n);
    this.#n += 1;
    return nonce;
  }

  async seal(associated: Uint8Array, plaintext: Uint8Array): Promise<Uint8Array> {
    const nonce = this.#nextNonce();
    return this.#crypto.seal(this.#key, { nonce, associated, data: plaintext });
  }

  async open(associated: Uint8Array, ciphertext: Uint8Array): Promise<Uint8Array> {
    const nonce = this.#nextNonce();
    if (ciphertext.length < TAG_BYTES) throw new LinkRefused({ why: "damaged" });
    const opened = await this.#crypto.open(this.#key, { nonce, associated, data: ciphertext });
    if (opened === undefined) throw new LinkRefused({ why: "damaged" });
    return opened;
  }
}

/** §4.3, for the two keys every step here needs. */
function hkdf(crypto: LinkCrypto, chainingKey: Uint8Array, input: Uint8Array) {
  const temp = crypto.hmacSha256(chainingKey, input);
  const first = crypto.hmacSha256(temp, Uint8Array.of(1));
  return [first, crypto.hmacSha256(temp, join(first, Uint8Array.of(2)))] as const;
}

/** §5.2. IK mixes a key before it seals anything, so the state without a key is left out. */
class SymmetricState {
  readonly #crypto: LinkCrypto;
  #h: Uint8Array;
  #ck: Uint8Array;
  #cipher: CipherState | undefined;

  constructor(crypto: LinkCrypto) {
    this.#crypto = crypto;
    // The name is under 32 bytes, so it fills the first hash with zeros after it.
    this.#h = new Uint8Array(KEY_BYTES);
    this.#h.set(new TextEncoder().encode(PROTOCOL_NAME));
    this.#ck = this.#h;
  }

  mixHash(data: Uint8Array): void {
    this.#h = this.#crypto.sha256(join(this.#h, data));
  }

  /** Mixes the secret of `own` and `theirKey` in, as each of the tokens es, ss, ee and se does. */
  mixSecret(own: KeyPair, theirKey: Uint8Array): void {
    const secret = this.#crypto.sharedSecret(own.privateKey, theirKey);
    if (secret === undefined) throw new LinkRefused({ why: "handshake" });
    const [ck, key] = hkdf(this.#crypto, this.#ck, secret);
    this.#ck = ck;
    this.#cipher = new CipherState(this.#crypto, key);
  }

  #keyed(): CipherState {
    if (this.#cipher === undefined) throw new Error("The handshake has mixed no key yet.");
    return this.#cipher;
  }

  async sealAndHash(plaintext: Uint8Array): Promise<Uint8Array> {
    const sealed = await this.#keyed().seal(this.#h, plaintext);
    this.mixHash(sealed);
    return sealed;
  }

  async openAndHash(ciphertext: Uint8Array): Promise<Uint8Array> {
    const opened = await this.#keyed().open(this.#h, ciphertext);
    this.mixHash(ciphertext);
    return opened;
  }

  /** The keys for the messages after the handshake: from the phone first, then from the computer. */
  split(): readonly [CipherState, CipherState] {
    const [first, second] = hkdf(this.#crypto, this.#ck, NOTHING);
    return [new CipherState(this.#crypto, first), new CipherState(this.#crypto, second)];
  }
}

/** What each side seals and opens with once the handshake is done. */
export interface Session {
  readonly sending: CipherState;
  readonly receiving: CipherState;
}

/** A key of its own, and words both sides must share for the handshake to work (§6). */
interface Side {
  readonly own: KeyPair;
  readonly prologue: Uint8Array;
}

function begin(crypto: LinkCrypto, prologue: Uint8Array, computerKey: Uint8Array) {
  const state = new SymmetricState(crypto);
  state.mixHash(prologue);
  state.mixHash(computerKey);
  return state;
}

/** Runs `step`. In a handshake a message that does not open means the keys do not fit. */
async function handshake<A>(step: () => Promise<A>): Promise<A> {
  try {
    return await step();
  } catch (error) {
    throw error instanceof LinkRefused ? new LinkRefused({ why: "handshake" }) : error;
  }
}

/**
 * The phone's side: it knows the computer's key before it starts. `finish` succeeds only for an
 * answer from the holder of that key. Anyone who later learns the computer's private key can read
 * the first payload, so it must hold nothing private (§7.7).
 */
export const startHandshake = (
  crypto: LinkCrypto,
  { own, theirKey, prologue }: Side & { readonly theirKey: Uint8Array },
  payload: Uint8Array,
) =>
  handshake(async () => {
    const state = begin(crypto, prologue, theirKey);
    const e = crypto.newKeyPair();
    state.mixHash(e.publicKey);
    state.mixSecret(e, theirKey);
    const s = await state.sealAndHash(own.publicKey);
    state.mixSecret(own, theirKey);
    const first = join(e.publicKey, s, await state.sealAndHash(payload));
    const finish = (second: Uint8Array) =>
      handshake(async () => {
        if (second.length < KEY_BYTES + TAG_BYTES) throw new LinkRefused({ why: "handshake" });
        const re = second.slice(0, KEY_BYTES);
        state.mixHash(re);
        state.mixSecret(e, re);
        state.mixSecret(own, re);
        const answer = await state.openAndHash(second.subarray(KEY_BYTES));
        const [sending, receiving] = state.split();
        return { payload: answer, session: { sending, receiving } satisfies Session };
      });
    return { first, finish };
  });

/**
 * The computer's side: it learns the phone's key from the first message. Anyone can send a
 * recorded first message again, so `theirKey` proves nothing until `session` opens a message.
 */
export const answerHandshake = (
  crypto: LinkCrypto,
  { own, prologue }: Side,
  first: Uint8Array,
  payload: Uint8Array,
) =>
  handshake(async () => {
    const sealedKeyEnd = 2 * KEY_BYTES + TAG_BYTES;
    if (first.length < sealedKeyEnd + TAG_BYTES) throw new LinkRefused({ why: "handshake" });
    const state = begin(crypto, prologue, own.publicKey);
    const re = first.slice(0, KEY_BYTES);
    state.mixHash(re);
    state.mixSecret(own, re);
    const theirKey = await state.openAndHash(first.subarray(KEY_BYTES, sealedKeyEnd));
    state.mixSecret(own, theirKey);
    const asked = await state.openAndHash(first.subarray(sealedKeyEnd));
    const e = crypto.newKeyPair();
    state.mixHash(e.publicKey);
    state.mixSecret(e, re);
    state.mixSecret(e, theirKey);
    const second = join(e.publicKey, await state.sealAndHash(payload));
    const [receiving, sending] = state.split();
    const session: Session = { sending, receiving };
    return { theirKey, payload: asked, second, session };
  });
