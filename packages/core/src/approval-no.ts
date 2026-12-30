// Whether the person's no to what an agent suggests still holds in a later turn (ARCHITECTURE §3.6).
// The turn that asked keeps its own noes, with the agent's exact words (one-card.ts in the app).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { isPersons } from "./message-reads.ts";
import { applicationOf } from "./questions.ts";
import type { RunEvent } from "./run-events.ts";
import { runsOf } from "./runs.ts";

/** A card of an earlier turn, as its run keeps it. */
export type AskedBefore = Extract<RunEvent, { readonly kind: "approval" }>;

/** How such a card ended where no yes was given. */
export type NoYes = "refused" | "unanswered";

/** Whether an agent of `application` read words the person sent it after `since`. */
const wroteSince = (application: number, since: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql`
      SELECT 1 FROM messages
      WHERE application_id = ${application} AND written_by IS NULL AND ${isPersons(sql)}
        AND read_run > 0 AND clear_id IS NULL
        AND MAX(sent_at, COALESCE(steered_at, '')) > ${since}
      LIMIT 1
    `;
    return rows.length > 0;
  });

/**
 * How the last card about the `same` thing ended in the turns before run `id`, where the person gave
 * no yes and wrote nothing to the agent since. A message they sent while a card was open comes after
 * one they never answered, but not after their no.
 */
export const noBefore = (id: number, same: (asked: AskedBefore) => boolean) =>
  Effect.gen(function* () {
    const application = yield* applicationOf(id);
    const cards = (yield* runsOf(application))
      .filter((run) => run.id < id)
      .flatMap(({ events }) =>
        events.flatMap((asked) => {
          if (asked.kind !== "approval" || !same(asked)) return [];
          const ended = events.find(
            (event) => event.kind === "approvalAnswer" && event.number === asked.number,
          );
          return [{ asked, ended: ended?.kind === "approvalAnswer" ? ended : undefined }];
        }),
      );
    const last = cards.at(-1);
    if (last === undefined) return undefined;
    const answer = last.ended?.answer ?? "unanswered";
    if (answer !== "refused" && answer !== "unanswered") return undefined;
    const since = answer === "refused" ? (last.ended?.at ?? last.asked.at) : last.asked.at;
    return (yield* wroteSince(application, since)) ? undefined : answer;
  });
