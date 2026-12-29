// The forms that waited as ready when the app closed, whose pages went with it (Next 888).
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK } from "./applications.ts";
import { movedSince } from "./attention.ts";
import { byHand, readyAs } from "./page-waits.ts";
import { append, runsOf } from "./runs.ts";

/**
 * Notes, as the app starts, each form that waited as ready when it closed, so it waits on the person
 * to have it filled or opened again. A status they chose since its run ended stands. An application
 * keeps its place in the list, as nothing about it is news.
 */
export const noteClosedPages = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const at = new Date(yield* Clock.currentTimeMillis).toISOString();
  const noting = Effect.gen(function* () {
    // Only a run that handed a form over as ready can count, and each is noted once. Reading every
    // run of every application would hold up the start. JSON escapes the quotes of what the agent
    // wrote, so no words of its own read as the note.
    const rows = yield* sql<{ id: number }>`
      SELECT id FROM applications a WHERE ${sql.in("status", AT_WORK)} AND EXISTS (
        SELECT 1 FROM agent_runs r WHERE r.application_id = a.id
          AND instr(r.events_json, 'ready_to_submit') > 0
          AND instr(r.events_json, '"kind":"pageClosed"') = 0
      )
    `;
    for (const { id } of rows) {
      const runs = yield* runsOf(id);
      if (byHand(runs) || readyAs(runs) !== "ready") continue;
      const handed = runs.findLast(({ events }) => events.some(({ kind }) => kind === "handoff"));
      if (handed === undefined) continue;
      yield* append(handed.id, [{ kind: "pageClosed", at }]);
      if (yield* movedSince(id, runs)) continue;
      yield* sql`UPDATE applications SET status = 'needs_you' WHERE id = ${id} AND status = 'ready'`;
    }
  });
  yield* sql.withTransaction(noting);
});
