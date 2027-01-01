// What a connection to the computer is made with, and the pairing it may be in the middle of.
import type { KeyPair } from "../phone-link/crypto.ts";
import type { Invite } from "../phone-link/invite.ts";
import type { CallTools } from "./call.ts";
import type { Stays } from "./pace.ts";

export interface Asking {
  readonly invite: Invite;
  readonly name: string;
  readonly own: KeyPair;
  /** How many calls came after the one that sent the code. */
  readonly again: number;
}

export interface PhoneTools extends CallTools {
  /** SHA-256 by the phone's own code. That of `crypto` would hold up the app over a large file. */
  readonly digest: (bytes: Uint8Array) => Promise<Uint8Array>;
  /** For an app that stays connected for days. */
  readonly stays?: Stays | undefined;
}
