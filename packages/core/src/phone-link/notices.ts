// How a phone gets notifications while its app is closed: through ApplyCalm's own server, which the
// person turns on at the phone (docs/ARCHITECTURE.md §8). The phone registers there, makes a key for
// the computer and hands it over, so the computer can reach this one phone and nothing else there.
import { Schema } from "effect";
import { LockScreenTexts } from "./lock-screen-texts.ts";

/** Apple takes 4 KB in all, and the words need most of it. */
const MOST_LOOKS = 600;

const Name = Schema.String.check(Schema.isPattern(/^[\w-]{1,64}$/u));

/** The status that stands on the phone's lock screen, which the computer keeps up to date from the
 * moment the app closes. */
export const HandedLockScreen = Schema.Struct({
  status: Name,
  /** What the phone's drawing gets beside the words, such as its colours. The computer passes it on
   * as it is. */
  looks: Schema.Record(Schema.String, Schema.Json).check(
    Schema.makeFilter((looks) => JSON.stringify(looks).length <= MOST_LOOKS),
  ),
  texts: LockScreenTexts,
});
export type HandedLockScreen = typeof HandedLockScreen.Type;

/** What the computer needs to reach the phone that hands it over. */
export const NoticesWay = Schema.Struct({
  /** What the server calls the phone. */
  phone: Name,
  /** The computer's own key there, which prints as `<redacted>`. */
  key: Schema.RedactedFromValue(Schema.String.check(Schema.isPattern(/^[\w-]{43}$/u))),
  /** The language of the phone's app, in which the computer writes the words. */
  language: Schema.String.check(Schema.isPattern(/^[a-z]{2,3}$/u)),
  /** Left out while none stands there. */
  lockScreen: Schema.optionalKey(HandedLockScreen),
});
export type NoticesWay = typeof NoticesWay.Type;

/** The way to the phone that asks, or null from one that wants no more notifications. */
export const SetNotices = Schema.NullOr(NoticesWay);

/** Whether the computer reached the phone that way, which it tries with a first notification. */
export const NoticesSet = Schema.Struct({
  reached: Schema.Boolean,
  /** The server takes nothing any more from the computer's version of ApplyCalm. */
  outdated: Schema.optionalKey(Schema.Literal(true)),
  /** The last status the computer took off the lock screen, which the phone cannot tell from one the
   * person swiped away. */
  tookOff: Schema.optionalKey(Name),
});
