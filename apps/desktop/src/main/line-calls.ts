// What the person does with the line of waiting applications, at the computer or from a phone
// (T3_FEATURES §2). job-line.ts carries it out.
import type { LineStart, WaitingLine } from "../shared/waiting-line.ts";
import { type Asker, THE_PAGE } from "./asker.ts";

/**
 * What the person does with the line, each a plain call for the page or for a phone. A phone's
 * fails when the person removed it by the time its step comes.
 */
export interface LineCalls {
  readonly view: () => Promise<WaitingLine>;
  /** Moves an entry to right before `before`, or to the end when it is null. */
  readonly move: (application: number, before: number | null, asker?: Asker) => Promise<void>;
  /** Takes an entry out, if whoever asks may `still` do so by then. Its turn stays due. */
  readonly remove: (application: number, still?: () => boolean) => Promise<void>;
  /**
   * Starts an entry ahead of the others. While every place is taken, or another agent is on its
   * website, it goes first in the line and stops nobody. With nobody signed in it keeps its place.
   */
  readonly startNow: (application: number, asker?: Asker) => Promise<LineStart>;
  /** Goes on with the entries that waited as the app closed. */
  readonly goOn: (asker?: Asker) => Promise<void>;
}

/**
 * What whoever pressed Start now hears of what it `did`. A phone hears only whether it did
 * anything, as phone apps from before know no more, and its next list shows what.
 */
export const startTold = (did: LineStart, { phone }: Asker): LineStart | boolean =>
  phone === undefined ? did : did === "started" || did === "first";

/**
 * `line`, whose failed presses go to `failed`, as the page's other buttons report theirs. A phone
 * hears of its own as well.
 */
export const reported = (line: LineCalls, failed: (error: unknown) => void): LineCalls => ({
  view: line.view,
  move: (application, before, asker = THE_PAGE) =>
    line.move(application, before, asker).catch(asker.failed(failed)),
  remove: (...one) => line.remove(...one).catch(failed),
  startNow: (application, asker = THE_PAGE) =>
    line.startNow(application, asker).catch((error: unknown) => {
      asker.failed(failed)(error);
      return "noRoom";
    }),
  goOn: (asker = THE_PAGE) => line.goOn(asker).catch(asker.failed(failed)),
});
