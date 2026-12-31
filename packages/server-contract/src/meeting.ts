// How a phone away from home and its computer meet at ApplyCalm's own server. Each opens a WebSocket
// there, and the server hands on what one says to the other. The two seal all of it for each other
// (packages/core, phone-link), so the server can read none of it, and it writes nothing down.
import { Redacted, Schema } from "effect";
import * as Base64Url from "effect/encoding/Base64Url";

/** Where each side opens its socket. */
export const MEET_PATHS = { computer: "/v1/meet/computer", phone: "/v1/meet/phone" } as const;

/** The longest message, which is one part of what the two sealed. */
export const MEET_MESSAGE_MAX = 65_535;

/** What the server says as it closes a socket, beside WebSocket's own codes. */
export const MEET_CLOSED = {
  /** The same computer waits on a newer socket, or another one that holds a copy of its data. */
  replaced: 4001,
  /** The phone's computer waits nowhere, and did not come within some seconds. */
  nobody: 4002,
  /** This version of the app is older than any the server still understands. */
  tooOld: 4003,
  /** The other one of the two left, or the phone did not speak. The server itself is well. */
  left: 4004,
} as const;

/** How often the server asks each socket for a sign of life. */
export const MEET_PING_MS = 30_000;

/** 32 random bytes in base64url, or the SHA-256 of such a key. It prints as `<redacted>`. */
export const MeetKey = Schema.RedactedFromValue(
  Schema.String.check(Schema.isPattern(/^[\w-]{43}$/u)),
);
export type MeetKey = typeof MeetKey.Type;

/**
 * The key for the phone of a computer that waits with `computers`. The server finds the two by it,
 * and it opens the phone's side alone, since nobody can work out the computer's key from it.
 */
export const phonesKey = (
  computers: MeetKey,
  sha256: (bytes: Uint8Array) => Uint8Array,
): MeetKey => {
  const text = new TextEncoder().encode(Redacted.value(computers));
  return Redacted.make(Base64Url.encode(sha256(text)));
};
