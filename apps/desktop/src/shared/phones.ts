// Settings, Phones: whether phones may connect, the ones that may, and how adding one stands
// (docs/ARCHITECTURE.md §8).
import { Schema } from "effect";

export const PhoneIdSchema = Schema.String.check(Schema.isPattern(/^\d{1,9}$/));

const PhoneNoticesSchema = Schema.Literals(["on", "failing", "outdated"]);
export type PhoneNoticesGo = typeof PhoneNoticesSchema.Type;

/** What is known of a phone's way over Tailscale: it has come that way, it said that it keeps this
 * computer's address there, or neither. One that knows this computer at another port finds it no way
 * at all, and has to be added again. Whether Tailscale is on at the phone nobody can see here. */
const OverTailscaleSchema = Schema.Literals(["came", "kept", "notYet", "addAgain"]);
export type OverTailscale = typeof OverTailscaleSchema.Type;

const PhoneSchema = Schema.Struct({
  id: Schema.String,
  /** What the phone calls itself. It came from outside, in any language. */
  name: Schema.String,
  lastSeenAt: Schema.String,
  /** It is connected now. */
  here: Schema.Boolean,
  /** It gets notifications while its app is closed. The last one did not get through, or this
   * computer's ApplyCalm is too old for the server. */
  notices: Schema.NullOr(PhoneNoticesSchema),
  /** It can also reach this computer through ApplyCalm's own server. Null while that is off or not
   * known. */
  away: Schema.NullOr(Schema.Boolean),
  tailscale: OverTailscaleSchema,
});
export type Phone = typeof PhoneSchema.Type;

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

const AwayTroubleSchema = Schema.Literals(["unread", "outdated", "replaced", "noServer"]);
export type AwayTrouble = typeof AwayTroubleSchema.Type;

/** The way through ApplyCalm's own server, which the person turns on. */
const AwaySchema = Schema.Union([
  Schema.Struct({ choice: Schema.Literals(["off", "offNotSaved"]) }),
  Schema.Struct({
    choice: Schema.Literal("on"),
    /** Why no phone can come this way now: this computer cannot read its keys, its ApplyCalm is too
     * old for the server, another computer waits in its place, or no server answers. */
    trouble: Schema.optionalKey(AwayTroubleSchema),
  }),
]);
export type PhonesAway = typeof AwaySchema.Type;

const PhonesSchema = Schema.Struct({
  access: Schema.Union([
    Schema.Struct({
      state: Schema.Literals(["off", "offNotSaved", "noAddress", "portTaken", "failed"]),
    }),
    Schema.Struct({
      state: Schema.Literal("on"),
      /** Another program holds the port on some of this computer's networks. */
      taken: Schema.optionalKey(Schema.Literal(true)),
    }),
  ]),
  /** This computer has an address of the person's Tailscale now. */
  tailscale: Schema.Boolean,
  /** Null in a build that knows no server. */
  away: Schema.NullOr(AwaySchema),
  phones: Schema.Array(PhoneSchema),
  pairing: Schema.NullOr(PairingSchema),
});
export type PhonesView = typeof PhonesSchema.Type;
export const parsePhones = Schema.decodeUnknownSync(PhonesSchema);

/** The person's answer to the question numbered `ask`, which one phone asks. */
export const AnswerPhoneSchema = Schema.Struct({ ask: Schema.Int, allow: Schema.Boolean });
type AnswerPhone = typeof AnswerPhoneSchema.Type;

/** The IPC channels behind `PhonesBridge`. */
export const PHONE_CHANNELS = {
  getPhones: "phones:get",
  turnPhoneAccess: "phones:turn-access",
  turnPhonesAway: "phones:turn-away",
  otherPhonePort: "phones:other-port",
  showPhoneCode: "phones:show-code",
  stopPairing: "phones:stop-pairing",
  answerPhone: "phones:answer",
  removePhone: "phones:remove",
  openTailscalePage: "phones:open-tailscale-page",
  phonesChanged: "phones:changed",
} satisfies Record<string, string>;

/** What the page asks of the main process for Settings' Phones. */
export interface PhonesBridge {
  /** Whether phones may connect, the ones allowed, and how adding one stands. */
  readonly getPhones: () => Promise<PhonesView>;
  readonly turnPhoneAccess: (on: boolean) => Promise<void>;
  /** Lets the phones connect from other networks through ApplyCalm's own server, or not any more. */
  readonly turnPhonesAway: (on: boolean) => Promise<void>;
  /** Leaves a port another program holds on any network. Each phone then has to read a new code. */
  readonly otherPhonePort: () => Promise<void>;
  /** Shows a code for one phone. It does nothing while no phone can reach this computer. */
  readonly showPhoneCode: () => Promise<void>;
  /** Puts the code away, or refuses the phone that asks. */
  readonly stopPairing: () => Promise<void>;
  readonly answerPhone: (answer: AnswerPhone) => Promise<void>;
  /** Removes an allowed phone and cuts it off at once. */
  readonly removePhone: (id: string) => Promise<void>;
  /** Opens Tailscale's own download page in the person's browser, and answers whether it opened. */
  readonly openTailscalePage: () => Promise<boolean>;
  readonly onPhonesChanged: (listener: () => void) => () => void;
}
