// How the agent came to the address a site card asks about, for the page that lists several cards
// (docs/DESIGN.md, Your turn). It tells how the address was found, and never that it is safe.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { isKnownEvent, type RunEvent } from "./run-events.ts";
import { rewrite } from "./runs.ts";

/** The host of the job's page as it opened, which the job's link may have sent the tab on to. */
const openedHost = (event: RunEvent): string[] =>
  event.kind === "step" && event.step === "openedJob" && event.detail !== undefined
    ? [URL.parse(`https://${event.detail}`)?.hostname ?? ""]
    : [];

/**
 * Keeps on run `id`'s site card whether its site is the job's own page's or one of `hosts`, which
 * the links of the pages the agent read name. A card that says it already stays as it is.
 */
export const noteLinked = (id: number, hosts: readonly string[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noting = rewrite(id, (saved) => {
      const led = new Set([...hosts, ...saved.filter(isKnownEvent).flatMap(openedHost)]);
      return saved.map((event) =>
        isKnownEvent(event) && event.kind === "site" && !event.framed && event.linked === undefined
          ? { ...event, linked: led.has(event.domain) }
          : event,
      );
    });
    yield* sql.withTransaction(noting);
  });
