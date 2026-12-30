// Who asks for a call: the app's own page, or a phone the person allowed (ARCHITECTURE §8). A call
// can wait its turn for a while, and a phone the person removes meanwhile may do nothing more.
import type { OneAtATime } from "./one-at-a-time.ts";
import type { FileParts } from "./phone-file.ts";

export interface Asker {
  /** The paired phone that asks, or undefined for the app's own page. */
  readonly phone?: number;
  /** Whether the person still allows it. */
  readonly still: () => boolean;
  /** Takes a failure that `report` shows on the desktop. A phone hears of it as well. */
  readonly failed: (report: (error: unknown) => void) => (error: unknown) => void;
  /** Whether it may send a form of the tab `tab` now. A phone may of the one it holds alone. */
  readonly holds: (tab: number) => boolean;
  /** The phone keeps the tab while Hand back asks if the form arrived. */
  readonly giving?: {
    readonly tab: number;
    readonly connection: object;
    readonly release: () => void;
  };
  /** What came of a file over the phone's connection. The app's own page sends none. */
  readonly parts?: FileParts;
}

export const THE_PAGE: Asker = {
  still: () => true,
  failed: (report) => report,
  holds: () => true,
};

/** A phone's call that is not carried out. The phone hears why, and the desktop shows no failure. */
export class Refused extends Error {}

/** Fails once the person removed the phone that asks, or turned Phone access off. */
export function checkStill({ still }: Asker): void {
  if (!still()) throw new Refused("The phone that asked is not allowed any more.");
}

/** The paired phone `phone`, for as long as `still` says that the person allows it. */
export const phoneAsker = (still: () => boolean, phone: number): Asker => ({
  phone,
  still,
  failed: (report) => (error) => {
    if (!(error instanceof Refused)) report(error);
    throw error;
  },
  holds: () => false,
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
