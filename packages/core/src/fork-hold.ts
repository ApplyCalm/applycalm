// What holds an application back beside the others for its job (forks.ts), so two are never both
// sent by accident: the agent opens the form of a fork only once the person asks for it, and none
// goes on past its approved CV before the person was told that another was sent.
import { Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationStatus, fillsForm, storedRoute } from "./applications.ts";
import { cvCardWaits, cvStep, type ShownRun } from "./page-waits.ts";
import { SENT } from "./postings.ts";
import type { RunEvent } from "./run-events.ts";

/** Whether an application was sent, or its person sent a form that may have been it. */
export const SentState = Schema.Literals(["maybe", "sent"]);
export type SentState = typeof SentState.Type;

const Known = Schema.fromJsonString(Schema.Record(Schema.String, SentState));
const knownJson = Schema.encodeSync(Known);
/** Stands in `known` for each sent one that is deleted, beside the numbers of the others. */
const GONE = "gone";

/** Whether application `a` was sent, or may have been. One archived since counts as it was before. */
const sentState = (sql: SqlClient.SqlClient) => sql`
  CASE
    WHEN ${sql.in("a.status", SENT)} OR (a.status = 'archived' AND (
      SELECT m.status FROM status_moves m
      WHERE m.application_id = a.id AND m.status <> 'archived' ORDER BY m.id DESC LIMIT 1
    ) IN ('applied', 'interview', 'offer')) THEN 'sent'
    WHEN EXISTS (
      SELECT 1 FROM agent_runs r, json_each(r.events_json) e
      WHERE r.application_id = a.id AND (
        (json_extract(e.value, '$.kind') = 'maybeSent'
          AND json_extract(e.value, '$.notArrived') IS NULL)
        -- A form that went counts unless its site is known not to have got it, or it is known
        -- not to be the application. The line that says what came of it is written later
        -- than its end, or never.
        OR (json_extract(e.value, '$.kind') = 'heldLetGo'
          AND json_extract(e.value, '$.notApplication') IS NULL AND NOT EXISTS (
          SELECT 1 FROM agent_runs o, json_each(o.events_json) d
          WHERE o.application_id = a.id AND json_extract(d.value, '$.kind') = 'heldEnded'
            AND json_extract(d.value, '$.form') = json_extract(e.value, '$.form')
            AND json_extract(d.value, '$.sent') = 0
            AND json_extract(d.value, '$.noAnswer') IS NULL
        ))
      )
    ) THEN 'maybe'
  END`;

/** Whether `application` was sent, or may have been, also while no other is kept for its job. */
export const sentOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ sent: Schema.NullOr(SentState) }),
      execute: (key) =>
        sql`SELECT ${sentState(sql)} AS sent FROM applications a WHERE a.id = ${key}`,
    });
    return Option.getOrElse(yield* find(application), () => ({ sent: null })).sent;
  });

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
  addedAt: Schema.String,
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
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Row,
      execute: (key) => sql`
        SELECT a.id, a.company, a.role_title AS role, s.name, a.status, f.family,
          f.came_from AS cameFrom, a.created_at AS addedAt, c.name AS cv, f.form_asked AS form, f.known_sent_json AS known,
          f.sent_gone AS gone, ${storedRoute(sql)} AS route,
          ${sentState(sql)} AS sent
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
  /** The same for as long as the same holds. */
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
  const gone = own.gone !== null && tells(own.gone, own.known[GONE]) ? own.gone : null;
  const sent = gone === null ? others : [...others, { id: null, state: gone }];
  const form = own.form === 0 && fillsForm(own.route);
  if (sent.length === 0 && !form) return undefined;
  return { sent, form, key: JSON.stringify([sent.map(({ id, state }) => [id, state]), form]) };
}

/** What holds `application` past its approved CV, or undefined when nothing does. */
export const forkHold = (application: number) =>
  Effect.map(familyOf(application), (family) => holdOf(family, application));

/** What the person knows as they go on with `application`: which others were sent, as it is saved. */
export const knownNow = (family: readonly Member[], application: number) => {
  const gone = family.find(({ id }) => id === application)?.gone ?? null;
  const sent = family.flatMap(({ id, sent: state }) =>
    state === null ? [] : [[String(id), state] as const],
  );
  return knownJson(Object.fromEntries(gone === null ? sent : [...sent, [GONE, gone] as const]));
};

/** What one that stays knows of the sent ones deleted, once `id`, sent as `state`, is one of them. */
function afterLeaving({ gone, known }: Member, id: number, state: SentState) {
  const { [String(id)]: ofIt, [GONE]: ofGone, ...rest } = known;
  const all = gone === "sent" ? gone : state;
  const told = !tells(state, ofIt) && (gone === null || !tells(gone, ofGone));
  return { gone: all, known: knownJson(told ? { ...rest, [GONE]: all } : rest) };
}

/**
 * Takes application `id`, about to be deleted, out of its family. If it was sent, the others keep
 * that, and so does each fork made from them later. A fork of it is no longer one of any.
 */
export const leaveFamily = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const family = yield* familyOf(id);
    const state = family.find((member) => member.id === id)?.sent ?? null;
    for (const other of family)
      if (other.id !== id && state !== null) {
        const { gone, known } = afterLeaving(other, id, state);
        yield* sql`
          UPDATE forks SET sent_gone = ${gone}, known_sent_json = ${known}
          WHERE application_id = ${other.id}
        `;
      }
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

/** The site cards of `events` and the answers to them, but for the ones about a frame. */
export function siteWords(events: readonly RunEvent[]) {
  let framed = false;
  return events.flatMap((event) => {
    if (event.kind === "site") framed = event.framed === true;
    return !framed && (event.kind === "site" || event.kind === "siteAnswer") ? [event] : [];
  });
}

/** Whether the person's last word on the form's site in `runs` is a yes. */
export function siteSettled(runs: readonly ShownRun[]): boolean {
  const last = siteWords(runs.flatMap((run) => run.events)).at(-1);
  return last?.kind === "siteAnswer" && last.confirmed;
}

/** What the person reads of what holds an application, and the key an answer to it names. */
export interface Notice extends Pick<ForkHold, "sent" | "key"> {
  /** Whether its button asks for the form. */
  readonly form: boolean;
}

/**
 * The notice of `application` among its `family`, or undefined when nothing holds it. The form is
 * offered once nothing else waits and the agent is not `busy`. The key tells whether it is, so a
 * press on the words that did not offer it asks for no form.
 */
export function noticeOf(
  family: readonly Member[],
  application: number,
  runs: readonly ShownRun[],
  busy: boolean,
): Notice | undefined {
  const hold = holdOf(family, application);
  if (hold === undefined) return undefined;
  const ready = cvStep(runs) === "approved" && siteSettled(runs) && !siteWaits(runs);
  const form = hold.form && ready && !busy;
  return { sent: hold.sent, form, key: JSON.stringify([hold.key, form]) };
}

/**
 * Whether the page shows `notice`. The form is asked for once nothing else waits, so its question
 * comes at its own time.
 */
export const isShown = ({ sent, form }: Notice): boolean => sent.length > 0 || form;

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
    if (siteWaits(runs) || cvCardWaits(runs)) return true;
    return cvStep(runs) === "approved" && holdOf(family, application) !== undefined;
  });
