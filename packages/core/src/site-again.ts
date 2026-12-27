// The site card once more for a form whose site the person took back in Settings, so they can say yes
// again (PRD, Journey B step 3). The new card stands in the feed as the first one did.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK, statusOf } from "./applications.ts";
import { append, changeStatus, confirmedHosts, runsOf, waitingAsk } from "./runs.ts";

/**
 * Asks once more about the form's site, whose yes the person took back in Settings, with the card
 * they answered before. Gives false where no such card was, its yes stands or an ask waits.
 */
export const askSiteAgain = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const asking = Effect.gen(function* () {
      const runs = yield* runsOf(application);
      const last = runs.at(-1);
      if (last === undefined || last.state === "working") return false;
      if (!AT_WORK.includes(yield* statusOf(application))) return false;
      const events = runs.flatMap((run) => run.events);
      const at = events.findLastIndex((event) => event.kind === "site" && !event.framed);
      const card = events[at];
      const answer = events.slice(at).find((event) => event.kind === "siteAnswer");
      if (card?.kind !== "site" || answer?.kind !== "siteAnswer" || !answer.confirmed) return false;
      if ((yield* confirmedHosts(application)).includes(card.domain)) return false;
      if ((yield* waitingAsk(application)) !== undefined) return false;
      yield* append(last.id, [
        { ...card, at: new Date(yield* Clock.currentTimeMillis).toISOString() },
      ]);
      yield* changeStatus(application, "needs_you");
      return true;
    });
    return yield* sql.withTransaction(asking);
  });
