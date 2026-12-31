// What Settings shows of the counts of use that a person can let ApplyCalm's own server have.
import { DayOfUse } from "@applycalm/server-contract/counts";
import { Schema } from "effect";

/** The IPC channel of what today comes to so far. bridge.ts holds the others. */
export const USE_TODAY = "use-counts:today";

const Shown = Schema.Struct({
  /** The app's own version, which goes out beside the day. */
  version: Schema.String,
  day: DayOfUse,
});
export type UseShown = typeof Shown.Type;
export type UseOfDay = UseShown["day"];

/** Null in a build that has no address of the server, and so sends none. */
export const parseCountsToday = Schema.decodeUnknownSync(Schema.NullOr(Shown));

export interface UseCountsBridge {
  /** All that goes out for today, as far as the day went. This sends nothing. */
  readonly countsToday: () => Promise<UseShown | null>;
}
