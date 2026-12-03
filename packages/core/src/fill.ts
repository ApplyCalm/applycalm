// Filling the form on the employer's site (PRD, Journey B steps 6 and 8): what ApplyCalm saw the
// agent fill, and the handoff that gives the tab to the person (ARCHITECTURE §4.3). Claude chose
// these while the owner was away (PROGRESS, Questions 14).
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { listEntries, loadProfile } from "./profile.ts";
import { givenAnswers, plainOf, savedAnswers, waitingQuestions } from "./questions.ts";
import type { PauseReason, RunEvent } from "./run-events.ts";
import { append, atWork, changeApplication } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** The profile's facts a field may take: its contact lines, each part of the name, and each place. */
const profileFacts = Effect.gen(function* () {
  const profile = yield* loadProfile;
  const entries = yield* listEntries;
  const name = profile?.fullName ?? "";
  const lines = [
    name,
    ...name.split(/\s+/),
    profile?.email,
    profile?.phone,
    profile?.location,
    profile?.notice,
    profile?.headline,
    ...(profile?.links ?? []),
    ...(profile?.workAuthorization ?? []),
    ...(profile?.languages ?? []),
    ...Object.values(profile?.preferences ?? {}),
    ...entries.flatMap((entry) => [entry.org, entry.title]),
  ];
  return new Set(lines.flatMap((line) => (line ? [plainOf(line)] : [])));
});

/** Adds `event` to run `id` while it is at work, at the time it happened. */
const keep = (id: number, event: (at: string) => RunEvent) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    yield* sql.withTransaction(Effect.andThen(atWork(id), append(id, [event(happened)])));
  });

/** The application of run `id`. */
const applicationOf = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ application: number }>`
      SELECT application_id AS application FROM agent_runs WHERE id = ${id}
    `;
    return rows[0]?.application;
  });

/**
 * Where `value` came from, for run `id`'s application: the person's answer on one of its cards,
 * an answer they saved, a fact of the profile, or none of these.
 */
const sourceOf = (id: number, value: string) =>
  Effect.gen(function* () {
    const plain = plainOf(value);
    const application = yield* applicationOf(id);
    const given = application === undefined ? [] : yield* givenAnswers(application);
    if (given.some(({ answer }) => plainOf(answer) === plain)) return "answered";
    if ((yield* savedAnswers).some(({ answer }) => plainOf(answer) === plain)) return "saved";
    return (yield* profileFacts).has(plain) ? "profile" : "other";
  });

/** Keeps that run `id`'s agent filled the field `field` with `value`, and where it came from. */
export const keepFilled = (
  id: number,
  { field, value }: { readonly field: string; readonly value: string },
) =>
  Effect.gen(function* () {
    const from = yield* sourceOf(id, value);
    yield* keep(id, (at) => ({ kind: "filled", field, from, at }));
  });

/** Keeps that run `id`'s agent attached `file`, of the application's folder, to the field `field`. */
export const keepAttached = (
  id: number,
  { field, file }: { readonly field: string; readonly file: string },
) => keep(id, (at) => ({ kind: "attached", field, file, at }));

/**
 * Keeps that run `id`'s agent gave the tab to the person for `reason`. A form ready to submit makes
 * the application ready, unless a question waits; any other reason waits on the person.
 */
export const handOff = (
  id: number,
  { reason, message }: { readonly reason: PauseReason; readonly message: string },
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const handing = Effect.gen(function* () {
      yield* atWork(id);
      const application = yield* append(id, [{ kind: "handoff", reason, message, at: happened }]);
      const asking = (yield* waitingQuestions(application)).length > 0;
      const status = reason === "ready_to_submit" && !asking ? "ready" : "needs_you";
      yield* changeApplication(application, { status });
    });
    yield* sql.withTransaction(handing);
  });

/** Whether run `id`'s agent has given the tab to the person, after which the run may not act. */
export const handedOver = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ id: number }>`
      SELECT agent_runs.id FROM agent_runs, json_each(agent_runs.events_json) AS event
      WHERE agent_runs.id = ${id} AND json_extract(event.value, '$.kind') = 'handoff'
      LIMIT 1
    `;
    return rows.length > 0;
  });

/**
 * The person's Hand back: the fill goes on, so an application that waited on them after a handoff
 * is in progress again. A form ready to submit stays ready.
 */
export const handBack = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ status: string }>`
      SELECT status FROM applications WHERE id = ${application}
    `;
    if (rows[0]?.status === "needs_you")
      yield* changeApplication(application, { status: "in_progress" });
  });
