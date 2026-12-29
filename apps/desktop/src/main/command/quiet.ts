export const POLL_MS = 1000;
/** A look that comes later than this came after a sleep of the computer. */
const SLEPT_MS = 5 * POLL_MS;

/** What a wait saw last: an application as it was then, and for how long it stayed that way. */
export interface Seen {
  readonly as: string;
  readonly ms: number;
  readonly at: number;
}

/** A look at the application, and when its read began and ended. */
interface Look {
  readonly as: string;
  readonly from: number;
  readonly to: number;
}

/** How long the app had from `before` to `now`. It had none of the time the computer slept. */
function timeSince(before: Seen, now: number): number {
  const ms = now - before.at;
  return ms <= SLEPT_MS ? ms : POLL_MS;
}

/**
 * What a wait saw once it took `look` after `before`. A read tells nothing of when in it the
 * application became so, so the time counts from the end of the first look to the start of a later.
 */
export function seen(look: Look, before?: Seen): Seen {
  if (before?.as !== look.as) return { as: look.as, ms: 0, at: look.to };
  return { as: look.as, ms: before.ms + timeSince(before, look.from), at: look.from };
}
