// What the computer's QR code holds. The same words can be copied and pasted, for a phone with no
// working camera. They open no link, since another app could claim it and get the code.
import { Option, Schema } from "effect";
import { PairingCode, Place } from "./messages.ts";

const Invite = Schema.fromJsonString(
  Schema.Struct({
    applycalm: Schema.Literal("phone"),
    ...Place.fields,
    /** The computer's public key. The phone talks to nobody who lacks the private one. */
    key: Schema.Uint8ArrayFromBase64Url.check(Schema.isBetweenLength(32, 32)),
    code: PairingCode,
  }),
);
export type Invite = Omit<typeof Invite.Type, "applycalm">;

export function writeInvite(invite: Invite): string {
  const text = Schema.encodeUnknownOption(Invite)({ applycalm: "phone", ...invite });
  return Option.getOrThrowWith(text, () => new Error("The invite does not match its schema."));
}

/** The invite in what the phone scanned or the person pasted, or undefined when it is none. */
export const readInvite = (text: string): Invite | undefined =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Invite)(text));
