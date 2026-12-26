// The person keeps one of the two versions they compared (compare-cvs.ts), as they read it. The
// first one's stays where it is, and a fork's goes back as "Bring this CV back" does (bring-back.ts).
import { Data, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { bringBack } from "./bring-back.ts";
import { type CvVersion, pressOf, twoVersions } from "./compare-cvs.ts";
import { sinceCard } from "./page-waits.ts";
import { rewriteEvents, runsOf } from "./runs.ts";

/** The two versions are not the ones the person read any more. */
export class VersionsChanged extends Data.TaggedError("VersionsChanged")<{
  readonly id: number;
}> {}

/** The two versions, the one of the application the other came from first. */
export interface TwoMade {
  readonly first: CvVersion;
  readonly fork: CvVersion;
}

/** Both versions `application` has beside each other, or undefined until both are made. */
export const bothMade = (application: number) =>
  Effect.map(twoVersions(application), (two): TwoMade | undefined =>
    two === undefined || two.first.made === "due" || two.fork.made === "due"
      ? undefined
      : { first: two.first.made, fork: two.fork.made },
  );

/** Keeps on the choice of the CV of `first` that its own version is the one of a press to go on with. */
const keepFirst = (first: number) =>
  Effect.gen(function* () {
    const runs = yield* runsOf(first);
    const [card] = sinceCard(runs);
    const run = runs.find(({ events }) => card !== undefined && events.includes(card));
    if (card === undefined || run === undefined || pressOf(runs) === undefined) return;
    const place = run.events.indexOf(card);
    let at = -1;
    yield* rewriteEvents(run.id, (event) => {
      at += 1;
      if (at !== place || event.kind !== "cvChoice" || event.two === undefined) return event;
      return { ...event, two: { ...event.two, kept: first } };
    });
  });

/**
 * Keeps the version of `which` of the two `application` compares, and answers the application that
 * has it then. `unchanged` says whether they are still what the person read, and is asked in the
 * transaction that keeps one, so a version made meanwhile is never kept unread.
 */
export const keepVersion = <E>(
  application: number,
  which: keyof TwoMade,
  unchanged: (two: TwoMade) => Effect.Effect<boolean, E, SqlClient.SqlClient>,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const keeping = Effect.gen(function* () {
      const two = yield* bothMade(application);
      if (two === undefined || !(yield* unchanged(two)))
        return yield* new VersionsChanged({ id: application });
      if (which === "fork") return yield* bringBack(two.fork.member.id);
      yield* keepFirst(two.first.member.id);
      return two.first.member.id;
    });
    return yield* sql.withTransaction(keeping);
  });
