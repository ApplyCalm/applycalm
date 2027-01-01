// The forms that waited on the person when the app closed, whose pages went with it: one handed over
// as ready (Next 888), and one held for Send it (Next 1431).
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK } from "./applications.ts";
import { movedSince } from "./attention.ts";
import { byHand, readyAs } from "./page-waits.ts";
import { isKnownEvent } from "./run-events.ts";
import { append, rewrite, runsOf } from "./runs.ts";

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

export type WaitingForm = { readonly run: number; readonly form: string };

/** Each form that waits for Send it by its notes, with its run. As the app starts, no tab holds one. */
export const waitingForms = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql<WaitingForm>`
    SELECT DISTINCT r.id AS run, json_extract(h.value, '$.form') AS form
    FROM agent_runs r, json_each(r.events_json) h
    WHERE instr(r.events_json, '"kind":"held"') > 0 AND json_extract(h.value, '$.kind') = 'held'
      AND NOT EXISTS (
        SELECT 1 FROM agent_runs o, json_each(o.events_json) e
        WHERE o.application_id = r.application_id
          AND json_extract(e.value, '$.kind') IN ('heldEnded', 'heldLetGo')
          AND json_extract(e.value, '$.form') = json_extract(h.value, '$.form')
      )
  `;
});

const lost = ({ form, at }: { readonly form: string; readonly at: string }) =>
  [
    { kind: "heldEnded", form, sent: false, at },
    { kind: "pageClosed", at },
  ] as const;

/** Ends `forms` unsent, as the page of each closed with the app when it stopped. */
export const endHeldForms = (forms: readonly WaitingForm[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // Beside the hold and at its time, as nobody knows when the app stopped. A note after the run's
    // own end would hide that the app cut it off.
    const ending = Effect.forEach(forms, ({ run, form }) =>
      rewrite(run, (saved) =>
        saved.flatMap((event) =>
          isKnownEvent(event) && event.kind === "held" && event.form === form
            ? [event, ...lost(event)]
            : [event],
        ),
      ),
    );
    yield* sql.withTransaction(ending);
  });
