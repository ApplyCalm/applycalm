// The site card once more for a form whose site the person took back in Settings, so they can say yes
// again (PRD, Journey B step 3). The new card stands in the feed as the first one did.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK, statusOf } from "./applications.ts";
import { append, changeStatus, confirmedHosts, runsOf, waitingAsk } from "./runs.ts";

/** What came of asking again: the card waits, the yes stands after all, or nothing could ask. */
export type AskedAgain = "asked" | "confirmed" | "notNow";
const gives = (came: AskedAgain) => came;

/**
 * Asks once more about the form's site, whose yes the person took back in Settings, with the card
 * they answered before. A portal's card asked whether the site is one, which their yes settled, so
 * the new card asks about the site alone.
 */
export const askSiteAgain = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const asking = Effect.gen(function* () {
      const runs = yield* runsOf(application);
      const last = runs.at(-1);
      if (last === undefined || last.state === "working") return gives("notNow");
      if (!AT_WORK.includes(yield* statusOf(application))) return gives("notNow");
      const events = runs.flatMap((run) => run.events);
      const at = events.findLastIndex((event) => event.kind === "site" && !event.framed);
      const card = events[at];
      const answer = events.slice(at).find((event) => event.kind === "siteAnswer");
      if (card?.kind !== "site" || answer?.kind !== "siteAnswer" || !answer.confirmed)
        return gives("notNow");
      if ((yield* confirmedHosts(application)).includes(card.domain)) return gives("confirmed");
      if ((yield* waitingAsk(application)) !== undefined) return gives("notNow");
      const { portal, onBoard, board, ...asked } = card;
      const own = (portal ? onBoard : board) ? { board: true as const } : {};
      const happened = new Date(yield* Clock.currentTimeMillis).toISOString();
      yield* append(last.id, [{ ...asked, ...own, again: true, at: happened }]);
      yield* changeStatus(application, "needs_you");
      return gives("asked");
    });
    return yield* sql.withTransaction(asking);
  });
