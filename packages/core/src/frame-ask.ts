// Asks the person about a frame of another site inside the form's page, such as an employer's page
// that holds its application system's form (ARCHITECTURE §4.5). Only the engine tells whose frame a
// field is in, so the agent can name no site here.
import { Clock, Data, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { append, atWork, changeStatus, confirmedHosts, noAskWaiting, runsOf } from "./runs.ts";

/** The person was asked about the frame's site before, or holds it, so no card asks again. */
export class FrameNotAsked extends Data.TaggedError("FrameNotAsked")<{ readonly domain: string }> {}

// As long as an address the agent may name (runs.ts), so the card stays one line of the feed.
const MOST_CHARS = 2000;

/** The page of a frame at `url`, without what follows it where that is too long to keep. */
function pageOf(url: URL): string {
  const page = new URL(url);
  page.hash = "";
  return page.href.length > MOST_CHARS ? `${page.origin}${page.pathname}` : page.href;
}

const applicationOf = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ application: number }>`
      SELECT application_id AS application FROM agent_runs WHERE id = ${id}
    `;
    return rows[0]?.application ?? (yield* Effect.die(new Error(`Run ${id} has no application.`)));
  });

/**
 * Asks the person whether the agent may fill the frame at `address`, for run `id`'s application. A
 * host is asked about once for an application, so a no is the person's last word on it.
 */
export const askFrame = (id: number, address: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const url = new URL(address);
    // As the guard reads it: a name written with its final dot is the same host.
    url.hostname = url.hostname.replace(/\.$/, "");
    const domain = url.hostname;
    const asking = Effect.gen(function* () {
      yield* atWork(id);
      const application = yield* applicationOf(id);
      yield* noAskWaiting(application);
      const events = (yield* runsOf(application)).flatMap((run) => run.events);
      const asked = events.some((event) => event.kind === "site" && event.domain === domain);
      if (asked || (yield* confirmedHosts(application)).includes(domain))
        return yield* new FrameNotAsked({ domain });
      yield* append(id, [{ kind: "site", address: pageOf(url), domain, framed: true, at }]);
      return yield* changeStatus(application, "needs_you");
    });
    yield* sql.withTransaction(asking);
  });
