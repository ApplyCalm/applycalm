/** What a page says on its console as the computer wakes (wake-main.ts). */
export const WAKES = "the computer wakes";

/** What a page says before the call that gets a made-up answer from then on (limit-main.ts). */
export const ANSWERS = "answers from now on: ";

/** The same, for an answer that waits until the page says `GIVES` with the call's channel. */
export const HOLDS = "holds its answer from now on: ";
export const GIVES = "gives its answer: ";

/** What a page says before the channel whose call is to fail from then on (limit-main.ts). */
export const FAILS = "fails from now on: ";

/** The file that says that a call is held, of the one `at` that says that calls will be. */
export const askedAt = (at: string): string => `${at}-asked`;
