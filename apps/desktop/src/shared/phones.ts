// Settings, Phones: whether phones may connect, the ones that may, and how adding one stands
// (docs/ARCHITECTURE.md §8).
import { Schema } from "effect";

const PhoneSchema = Schema.Struct({
  id: Schema.String,
  /** What the phone calls itself. It came from outside, in any language. */
  name: Schema.String,
  lastSeenAt: Schema.String,
  /** It is connected now. */
  here: Schema.Boolean,
});

const PairingSchema = Schema.Union([
  Schema.Struct({
    state: Schema.Literal("code"),
    /** What the phone reads, from the screen or pasted. */
    text: Schema.String,
    /** When the code ends, in milliseconds since 1970. */
    until: Schema.Number,
  }),
  Schema.Struct({
    state: Schema.Literal("asking"),
    ask: Schema.Int,
    name: Schema.String,
    digits: Schema.String,
  }),
  /** The phone that asked is gone, and its code is used up. */
  Schema.Struct({ state: Schema.Literal("gone") }),
]);
export type PairingShown = typeof PairingSchema.Type;

const PhonesSchema = Schema.Struct({
  access: Schema.Union([
    Schema.Struct({ state: Schema.Literals(["off", "noAddress", "failed"]) }),
    Schema.Struct({ state: Schema.Literal("on") }),
    Schema.Struct({ state: Schema.Literal("portTaken"), port: Schema.Int }),
  ]),
  phones: Schema.Array(PhoneSchema),
  pairing: Schema.NullOr(PairingSchema),
});
export type PhonesView = typeof PhonesSchema.Type;
