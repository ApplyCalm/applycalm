// How the agent came to the address a site card asks about, for the page that lists several cards
// (docs/DESIGN.md, Your turn). It tells how the address was found, and never that it is safe.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { isKnownEvent, type RunEvent } from "./run-events.ts";
import { rewrite, runsOf } from "./runs.ts";
import { siteHost, siteOf } from "./site-host.ts";

/**
 * The site an event tells the way to: of the job's page as it opened, which the job's link may have
 * sent the tab on to, or of an earlier card whose site a page led to. A card the person said no to,
 * whose answer is the event after it, leads nowhere.
 */
function ledBy(event: RunEvent, answer: RunEvent | undefined): string[] {
  if (event.kind === "site") {
    const refused = answer?.kind === "siteAnswer" && !answer.confirmed;
    return event.linked === true && !refused ? [siteHost(event.domain)] : [];
  }
  if (event.kind !== "step" || event.step !== "openedJob" || event.detail === undefined) return [];
  return [siteOf(`https://${event.detail}`)];
}

const isAboutSite = ({ kind }: RunEvent) => kind === "site" || kind === "siteAnswer";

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
      const led = new Set(hosts.map(siteHost));
      for (const [at, event] of events.entries())
        for (const site of ledBy(event, events.slice(at + 1).find(isAboutSite))) led.add(site);
      yield* rewrite(run, (saved) =>
        saved.map((event) =>
          isKnownEvent(event) &&
          event.kind === "site" &&
          !event.framed &&
          event.linked === undefined
            ? { ...event, linked: led.has(siteHost(event.domain)) }
            : event,
        ),
      );
    });
    yield* sql.withTransaction(noting);
  });
