// How a phone gets notifications while its app is closed: through ApplyCalm's own server, which the
// person turns on at the phone (docs/ARCHITECTURE.md §8). The phone registers there, makes a key for
// the computer and hands it over, so the computer can reach this one phone and nothing else there.
import { Schema } from "effect";

/** What the computer needs to reach the phone that hands it over. */
export const NoticesWay = Schema.Struct({
  /** What the server calls the phone. */
  phone: Schema.String.check(Schema.isPattern(/^[\w-]{1,64}$/u)),
  /** The computer's own key there, which prints as `<redacted>`. */
  key: Schema.RedactedFromValue(Schema.String.check(Schema.isPattern(/^[\w-]{43}$/u))),
  /** The language of the phone's app, in which the computer writes the words. */
  language: Schema.String.check(Schema.isPattern(/^[a-z]{2,3}$/u)),
});
export type NoticesWay = typeof NoticesWay.Type;

/** The way to the phone that asks, or null from one that wants no more notifications. */
export const SetNotices = Schema.NullOr(NoticesWay);

/** Whether the computer reached the phone that way, which it tries with a first notification. */
export const NoticesSet = Schema.Struct({
  reached: Schema.Boolean,
  /** The server takes nothing any more from the computer's version of ApplyCalm. */
  outdated: Schema.optionalKey(Schema.Literal(true)),
});
