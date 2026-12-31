// What a phone and its computer send. The words of a notice and of the lock screen name the company
// and the job, so the server passes them on and neither keeps nor logs them (the owner, 2026-12-31).
import { Schema } from "effect";
import { DeviceKey, Id } from "./caller.ts";

const text = (most: number) => Schema.String.check(Schema.isBetweenLength(1, most));

/** What a phone gets once, as the server cannot tell it again. */
export const Registered = Schema.Struct({ id: Id, key: DeviceKey });

/**
 * The address that Apple gave this app on this phone, in small hex letters, so that one address has
 * one form. It changes, and Apple can end it.
 */
const AppleToken = Schema.String.check(Schema.isPattern(/^[\da-f]{16,512}$/u));

/** The address that Google gave this app on this phone. Google says nothing of its form. */
const GoogleToken = Schema.String.check(Schema.isPattern(/^[\w:.~-]{16,4096}$/u));

/** The status that stands on the lock screen now, which the phone itself started. */
const OnLockScreen = Schema.Struct({
  /** What the phone calls this one. A late call about an earlier one then changes nothing. */
  status: Id,
  /** The name that the phone app gave the drawing it shows there. As it ends, it gets `{}`. */
  card: Schema.String.check(Schema.isPattern(/^\w{1,40}$/u)),
  token: AppleToken,
});

/** Computers that may reach one phone. */
const MOST_COMPUTERS = 10;

const ANY_PHONE = {
  /** Higher with each change, so an older one that arrives after a newer one is refused. */
  change: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  /** The keys of the computers that may reach it. The phone makes each and gives it to one. */
  computers: Schema.Array(DeviceKey).check(Schema.isMaxLength(MOST_COMPUTERS)),
};

/** Where it can be told things now. Null where it shows none, or the person said no. */
const IPhone = Schema.Struct({
  ...ANY_PHONE,
  system: Schema.Literal("ios"),
  /** Whether the tokens are from Apple's test service, as those of an app built for a test are. */
  sandbox: Schema.Boolean,
  notices: Schema.NullOr(AppleToken),
  lockScreen: Schema.NullOr(OnLockScreen),
});
const AndroidPhone = Schema.Struct({
  ...ANY_PHONE,
  system: Schema.Literal("android"),
  notices: Schema.NullOr(GoogleToken),
});

/**
 * All that a phone says of itself. It sends the whole of it with each change, so one call that is
 * made twice or arrives late leaves nothing half done.
 */
export const PhoneState = Schema.Union([IPhone, AndroidPhone]);

/** One notification, in the phone's language. */
export const Notice = Schema.Struct({
  title: text(120),
  body: text(300),
  /** The application a tap opens, as the computer numbers it. Without one a tap opens the list. */
  application: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^\d{1,9}$/u))),
  /** A second one with the same mark takes the place of the first, so one sent twice shows once. */
  replaces: Schema.String.check(Schema.isPattern(/^[\w-]{1,64}$/u)),
});

/** Apple takes 4,096 bytes with what stands around it. */
const MOST_SHOWN_BYTES = 3_800;

/** Whether Apple takes `shows`, which stands as a text inside the JSON of the push. */
export const fitsLockScreen = (shows: string): boolean =>
  new TextEncoder().encode(JSON.stringify(shows)).byteLength <= MOST_SHOWN_BYTES;

export const LockScreen = Schema.Struct({
  /** What the phone's drawing gets, as JSON. The server does not read it. */
  shows: Schema.String.check(Schema.makeFilter(fitsLockScreen)),
  /** From when the lock screen says that this may be out of date. */
  oldAt: Schema.DateTimeUtcFromString,
  /** Whether it says something new. What only moves `oldAt` on may wait until the phone is awake. */
  news: Schema.Boolean,
});
