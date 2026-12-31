// Why the server did not do what a call asked. The app tells them apart by `_tag`, which stays as it
// is once an app that reads it is released.
import { Schema } from "effect";

/** Nobody has this key, or no longer. A phone registers again, and a computer waits for a new key. */
export class KeyRefused extends Schema.TaggedError<KeyRefused>()(
  "KeyRefused",
  {},
  { httpApiStatus: 401 },
) {}

/** No phone has this id, or this key may not reach it. The answer does not say which. */
export class NoSuchPhone extends Schema.TaggedError<NoSuchPhone>()(
  "NoSuchPhone",
  {},
  { httpApiStatus: 404 },
) {}

/**
 * The phone has no place to show it: it gave no token for it, another status stands on its lock
 * screen, or its system says that the token is over, as for an app that was deleted.
 */
export class TokenGone extends Schema.TaggedError<TokenGone>()(
  "TokenGone",
  {},
  { httpApiStatus: 410 },
) {}

/** This version of the app is older than any the server still understands. */
export class AppTooOld extends Schema.TaggedError<AppTooOld>()(
  "AppTooOld",
  {},
  { httpApiStatus: 426 },
) {}

/** Too many calls in a short time. The next one may come after `seconds`. */
export class TooMany extends Schema.TaggedError<TooMany>()(
  "TooMany",
  { seconds: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 86_400 })) },
  { httpApiStatus: 429 },
) {}

/** A later change of this phone came first. To change it still, the phone goes on from `latest`. */
export class Outdated extends Schema.TaggedError<Outdated>()(
  "Outdated",
  { latest: Schema.Int },
  { httpApiStatus: 409 },
) {}

/** The phone's system did not take it now. The server keeps nothing, so the computer asks again. */
export class NotPassedOn extends Schema.TaggedError<NotPassedOn>()(
  "NotPassedOn",
  {},
  { httpApiStatus: 502 },
) {}
