// How the agent came to the address a site card asks about, for the page that lists several cards
// (docs/DESIGN.md, Your turn). It tells how the address was found, and never that it is safe.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { isKnownEvent, type RunEvent } from "./run-events.ts";
import { rewrite, runsOf } from "./runs.ts";

/**
 * The host an event tells the way to: of the job's page as it opened, which the job's link may have
 * sent the tab on to, or of an earlier card whose site a page led to.
 */
function ledBy(event: RunEvent): string[] {
  if (event.kind === "site") return event.linked === true ? [event.domain] : [];
  if (event.kind !== "step" || event.step !== "openedJob" || event.detail === undefined) return [];
  return [URL.parse(`https://${event.detail}`)?.hostname ?? ""];
}

interface Asks {
  readonly application: number;
  /** The run whose card asks. */
  readonly run: number;
}

/**
 * Keeps on the run's site card whether its site is the job's own page's or one of `hosts`, which
 * links of other sites' pages name. Every run counts, as the next one opens no job again. A card
 * that says it already stays as it is.
 */
export const noteLinked = ({ application, run }: Asks, hosts: readonly string[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noting = Effect.gen(function* () {
      const events = (yield* runsOf(application)).flatMap((one) => one.events);
      const led = new Set([...hosts, ...events.flatMap(ledBy)]);
      yield* rewrite(run, (saved) =>
        saved.map((event) =>
          isKnownEvent(event) &&
          event.kind === "site" &&
          !event.framed &&
          event.linked === undefined
            ? { ...event, linked: led.has(event.domain) }
            : event,
        ),
      );
    });
    yield* sql.withTransaction(noting);
  });
