// Who asks for a call: the app's own page, or a phone the person allowed (ARCHITECTURE §8). A call
// can wait its turn for a while, and a phone the person removes meanwhile may do nothing more.
import type { OneAtATime } from "./one-at-a-time.ts";

export interface Asker {
  /** Whether the person still allows it. */
  readonly still: () => boolean;
  /** Takes a failure that `report` shows on the desktop. A phone hears of it as well. */
  readonly failed: (report: (error: unknown) => void) => (error: unknown) => void;
}

export const THE_PAGE: Asker = { still: () => true, failed: (report) => report };

/** The person removed the phone, or turned Phone access off, before its call was carried out. */
class NoLongerAllowed extends Error {
  constructor() {
    super("The phone that asked is not allowed any more.");
  }
}

export function checkStill({ still }: Asker): void {
  if (!still()) throw new NoLongerAllowed();
}

/** A phone, for as long as `still` says that the person allows it. */
export const phoneAsker = (still: () => boolean): Asker => ({
  still,
  failed: (report) => (error) => {
    if (!(error instanceof NoLongerAllowed)) report(error);
    throw error;
  },
});

/** `queue` for the steps of `asker`, none of which begins once it is not allowed any more. */
export const queueOf = (queue: OneAtATime, asker: Asker): OneAtATime => ({
  ...queue,
  inTurn: (step) =>
    queue.inTurn(async () => {
      checkStill(asker);
      return step();
    }),
});
