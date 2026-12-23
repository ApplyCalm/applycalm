// The one-time codes of pairing, on the computer alone. They live in memory, so closing the app
// ends the one on show.
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { Clock, Effect, Redacted } from "effect";
import type { PairingCode } from "./messages.ts";

/** How long a code works, as T3 Code's (PairingGrantStore.ts). */
export const CODE_LASTS_MS = 5 * 60 * 1000;

const digestOf = (code: PairingCode) => createHash("sha256").update(Redacted.value(code)).digest();

/** The code on show. One is live at a time, and a new one ends the one before it. */
export class PairingCodes {
  #live: { readonly digest: Buffer; readonly until: number } | undefined;

  readonly issue: Effect.Effect<PairingCode> = Effect.map(Clock.currentTimeMillis, (now) => {
    const code = Redacted.make(randomBytes(16).toString("base64url"));
    this.#live = { digest: digestOf(code), until: now + CODE_LASTS_MS };
    return code;
  });

  /** Whether `code` is the live one. A yes uses it up. */
  spend(code: PairingCode): Effect.Effect<boolean> {
    return Effect.map(Clock.currentTimeMillis, (now) => {
      const live = this.#live;
      if (live === undefined || now >= live.until) return false;
      if (!timingSafeEqual(digestOf(code), live.digest)) return false;
      this.#live = undefined;
      return true;
    });
  }
}

/**
 * Six digits for the person to compare on both screens before they press Allow. The computer draws
 * them for the one connection that spent the code and sends them inside it. Digits worked out from
 * the handshake would show to anyone who has the QR code and hears the network, who could then try
 * connections until one of theirs got the same digits.
 */
export const sixDigits = (): string => String(randomInt(1_000_000)).padStart(6, "0");
