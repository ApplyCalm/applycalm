// What holds an application back beside the others for its job (forks.ts), so two are never both
// sent by accident: the agent opens the form of a fork only once the person asks for it, and none
// goes on past its approved CV before the person was told that another was sent.
import { Data, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationStatus, fillsForm, storedRoute } from "./applications.ts";
import { cvStep, type ShownRun } from "./page-waits.ts";
import { SENT } from "./postings.ts";

/** Whether an application was sent, or its person sent a form that may have been it. */
export const SentState = Schema.Literals(["maybe", "sent"]);
export type SentState = typeof SentState.Type;

const Known = Schema.fromJsonString(Schema.Record(Schema.String, SentState));
export const knownJson = Schema.encodeSync(Known);

const Row = Schema.Struct({
  id: Schema.Int,
  company: Schema.NullOr(Schema.String),
  role: Schema.NullOr(Schema.String),
  /** The name the person gave it, or the one it got as a fork. */
  name: Schema.NullOr(Schema.String),
  status: ApplicationStatus,
  family: Schema.Int,
  /** The application it is a fork of, or null for the first one or once that one is deleted. */
  cameFrom: Schema.NullOr(Schema.Int),
  /** The name of the CV chosen for it, if one was. */
  cv: Schema.NullOr(Schema.String),
  sent: Schema.NullOr(SentState),
  form: Schema.Int,
  known: Known,
  gone: Schema.NullOr(SentState),
  route: Schema.NullOr(Schema.String),
});
export type Member = typeof Row.Type;

/**
 * The applications kept for the job of `application`, itself among them, the first first, or none
 * while it has no fork. One archived counts as sent when it was sent before that.
 */
export const familyOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const sent = sql.in("a.status", SENT);
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Row,
      execute: (key) => sql`
        SELECT a.id, a.company, a.role_title AS role, s.name, a.status, f.family,
          f.came_from AS cameFrom, c.name AS cv, f.form_asked AS form, f.known_sent_json AS known,
          f.sent_gone AS gone, ${storedRoute(sql)} AS route,
          CASE
            WHEN ${sent} OR (a.status = 'archived' AND (
              SELECT m.status FROM status_moves m
              WHERE m.application_id = a.id AND m.status <> 'archived' ORDER BY m.id DESC LIMIT 1
            ) IN ('applied', 'interview', 'offer')) THEN 'sent'
            WHEN EXISTS (
              SELECT 1 FROM agent_runs r, json_each(r.events_json) e
              WHERE r.application_id = a.id AND json_extract(e.value, '$.kind') = 'maybeSent'
            ) THEN 'maybe'
          END AS sent
        FROM forks f JOIN applications a ON a.id = f.application_id
          LEFT JOIN thread_state s ON s.application_id = a.id
          LEFT JOIN cvs c ON c.id = a.cv_id
        WHERE f.family = (SELECT family FROM forks WHERE application_id = ${key})
        ORDER BY a.id
      `,
    });
    return yield* findAll(application);
  });

/** What holds an application: others sent that its person was not told of, or its form unasked. */
export interface ForkHold {
  /** The others the person was not told of, with one they deleted as null. */
  readonly sent: readonly { readonly id: number | null; readonly state: SentState }[];
  /** Whether the agent waits for the person to ask for the form. */
  readonly form: boolean;
  /** The same for as long as the same holds, so an answer is to what the person read. */
  readonly key: string;
}

const tells = (state: SentState, known: SentState | undefined) =>
  known === undefined || (state === "sent" && known === "maybe");

/** What holds `application` among its `family`, or undefined when nothing does. */
export function holdOf(family: readonly Member[], application: number): ForkHold | undefined {
  const own = family.find(({ id }) => id === application);
  if (own === undefined) return undefined;
  const others = family.flatMap(({ id, sent }) =>
    id !== application && sent !== null && tells(sent, own.known[String(id)])
      ? [{ id, state: sent }]
      : [],
  );
  const sent = own.gone === null ? others : [...others, { id: null, state: own.gone }];
  const form = own.form === 0 && fillsForm(own.route);
  if (sent.length === 0 && !form) return undefined;
  return { sent, form, key: JSON.stringify([sent.map(({ id, state }) => [id, state]), form]) };
}

/** What holds `application` past its approved CV, or undefined when nothing does. */
export const forkHold = (application: number) =>
  Effect.map(familyOf(application), (family) => holdOf(family, application));

/**
 * Takes application `id`, about to be deleted, out of its family. One of the others that its person
 * was not told of as sent keeps that, and a fork of it is no longer one of any.
 */
export const leaveFamily = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const family = yield* familyOf(id);
    const state = family.find((member) => member.id === id)?.sent ?? null;
    for (const other of family)
      if (other.id !== id && state !== null && tells(state, other.known[String(id)]))
        yield* sql`
          UPDATE forks SET sent_gone = ${other.gone === "sent" ? "sent" : state}
          WHERE application_id = ${other.id}
        `;
    yield* sql`UPDATE forks SET came_from = NULL WHERE came_from = ${id}`;
    yield* sql`DELETE FROM forks WHERE application_id = ${id}`;
  });

/** Another application for the same job was sent, and the person has not said to go on. */
export class OtherSent extends Data.TaggedError("OtherSent")<{ readonly id: number }> {}

/** Fails while the person was not told that another application for this job was sent. */
export const noOtherSent = (application: number) =>
  Effect.gen(function* () {
    if (((yield* forkHold(application))?.sent.length ?? 0) > 0)
      yield* new OtherSent({ id: application });
  });

/** Whether a site card of `runs` waits on the person. */
export const siteWaits = (runs: readonly ShownRun[]) =>
  runs.flatMap((run) => run.events).findLast(({ kind }) => kind === "site" || kind === "siteAnswer")
    ?.kind === "site";

/**
 * Whether `application`, one of several for its job, waits on the person and not on the agent: a
 * fork can hold a site card and a CV card at once, and both can wait past an answer to the other.
 */
export const personFirst = (
  application: number,
  runs: readonly (ShownRun & { readonly state: string })[],
) =>
  Effect.gen(function* () {
    const family = yield* familyOf(application);
    const own = family.find(({ id }) => id === application);
    if (own === undefined || own.route === null) return false;
    if (runs.some(({ state }) => state === "working")) return false;
    const step = cvStep(runs);
    if (siteWaits(runs) || step === "choice" || step === "changes") return true;
    return step === "approved" && holdOf(family, application) !== undefined;
  });
