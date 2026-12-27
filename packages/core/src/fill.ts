// Filling the form on the employer's site (PRD, Journey B steps 6 and 8): what ApplyCalm saw the
// agent fill, and the handoff that gives the tab to the person (ARCHITECTURE §4.3). Claude chose
// these while the owner was away (PROGRESS, Questions 14).
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK, statusOf } from "./applications.ts";
import { dueTurn } from "./fit.ts";
import { forkHold } from "./fork-hold.ts";
import { closedBeforeApplying } from "./postings.ts";
import { preferenceFacts } from "./preferences.ts";
import { listEntries, loadProfile } from "./profile.ts";
import { givenAnswers, plainOf, savedAnswers, waitingQuestions } from "./questions.ts";
import type { NewRunEvent, PauseReason, RunEvent } from "./run-events.ts";
import {
  byHand,
  maybeSentIn,
  onThisForm,
  pageWaitsAfter,
  questionWaits,
  readyAs,
  readyStands,
} from "./page-waits.ts";
import { append, atWork, changeStatus, runsOf, type StoredRun, waitingAsk } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

// Wide Latin letters and signs, the wide space and half-width kana, which a form in Japanese or
// Chinese may ask for in place of the usual ones. No other letter is folded: H₂ is not H2.
const OTHER_WIDTH = /[\uFF01-\uFF5E\u3000\uFF61-\uFF9F]+/gu;

/** `text` as a filled value or a label is compared: its words alone, in letters of one width. */
const comparedOf = (text: string) =>
  plainOf(text.replaceAll(OTHER_WIDTH, (run) => run.normalize("NFKC")));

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
    ...preferenceFacts(profile?.preferences ?? {}),
    ...entries.flatMap((entry) => [entry.org, entry.title]),
  ];
  return new Set(lines.flatMap((line) => (line ? [comparedOf(line)] : [])));
});

/** Adds `event` to run `id` while it is at work, at the time it happened. */
const keep = (id: number, event: (at: string) => NewRunEvent) =>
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

// A label's mark of a required or an optional field, its stops, and the marks that set the
// direction of its text, as an Arabic label may hold, are no part of its question.
const REQUIRED = [
  "required|optional|mandatory|مطلوب|إلزامي|اختياري|pflichtfeld|erforderlich|obligatoire|requis|facultatif|optionnel",
  "obligatorio|requerido|opcional|obrigatório|obbligatorio|facoltativo|verplicht|optioneel|obligatorisk|obligatoriskt",
  "valfritt|frivilligt|påkrevd|påkrævet|valgfritt|valgfri|pakollinen|valinnainen|wymagane|opcjonalne|povinné|nepovinné",
  "volitelné|voliteľné|kötelező|opcionális|obligatoriu|opțional|obavezno|neobavezno|обавезно|задължително|по избор",
  "обязательно|необязательно|обов'язково|необов'язково|υποχρεωτικό|προαιρετικό|zorunlu|isteğe bağlı|חובה|רשות",
  "الزامی|ضروری|اختیاری|لازمی|अनिवार्य|आवश्यक|वैकल्पिक|আবশ্যক|ঐচ্ছিক|wajib|opsional|bắt buộc|không bắt buộc",
  "จำเป็น|ไม่บังคับ|必須|任意|必填|必选|必選|选填|選填|可选|필수|선택",
].join("|");
const MARKS = new RegExp(`[(\\[【]\\s*(?:${REQUIRED})\\s*[)\\]】]|[*:?؟.。!]|\\p{Cf}`, "giu");

/** A question or a field's label as the two are compared, without marks, case or extra spaces. */
const askedOf = (label: string) => plainOf(comparedOf(label).replace(MARKS, " "));

/** A field the agent filled: its name, the named groups around it, and its value. */
interface Filled {
  readonly field: string;
  readonly value: string;
  readonly groups?: readonly string[];
  /** How many fields of its name and groups came before it on the page. */
  readonly nth?: number;
}

/**
 * Where a filled value came from, for run `id`'s application: the person's answer on one of its
 * cards, an answer they saved to the question the field or a group around it asks, a fact of the
 * profile, or none of these.
 */
const sourceOf = (id: number, { field, value, groups = [] }: Filled) =>
  Effect.gen(function* () {
    const plain = comparedOf(value);
    const application = yield* applicationOf(id);
    const given = application === undefined ? [] : yield* givenAnswers(application);
    if (given.some(({ answer }) => comparedOf(answer) === plain)) return "answered";
    // A name of marks alone asks nothing, so no question of marks alone fits it.
    const asks = new Set([field, ...groups].map(askedOf).filter((asked) => asked !== ""));
    const saved = yield* savedAnswers;
    const fits = ({ question, answer }: (typeof saved)[number]) =>
      comparedOf(answer) === plain && asks.has(askedOf(question));
    if (saved.some(fits)) return "saved";
    return (yield* profileFacts).has(plain) ? "profile" : "other";
  });

/** Keeps that run `id`'s agent filled a field, where it stands on the page, and where its value came from. */
export const keepFilled = (id: number, filled: Filled) =>
  Effect.gen(function* () {
    const { field, groups = [], nth = 0 } = filled;
    const from = yield* sourceOf(id, filled);
    const place = {
      ...(groups.length === 0 ? {} : { groups }),
      ...(nth > 0 ? { nth } : {}),
    };
    yield* keep(id, (at) => ({ kind: "filled", field, ...place, from, at }));
  });

/** Keeps that run `id`'s agent attached `file`, of the application's folder, to the field `field`. */
export const keepAttached = (
  id: number,
  { field, file }: { readonly field: string; readonly file: string },
) => keep(id, (at) => ({ kind: "attached", field, file, at }));

/**
 * Keeps that run `id`'s agent gave the tab to the person for `reason`. A form ready to submit makes
 * the application ready, unless a question or a frame's card waits, or a yes to that card leaves the
 * frame to fill. Any other reason waits on the person.
 */
export const handOff = (
  id: number,
  handoff: {
    readonly reason: PauseReason;
    readonly message: string;
    readonly site?: string | undefined;
    readonly portal?: true;
  },
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const { reason, message, site, portal } = handoff;
    const on = { ...(site === undefined ? {} : { site }), ...(portal ? { portal } : {}) };
    const handing = Effect.gen(function* () {
      yield* atWork(id);
      const application = yield* append(id, [
        { kind: "handoff", reason, message, ...on, at: happened },
      ]);
      const asks = (yield* waitingAsk(application)) !== undefined;
      const asking = asks || (yield* waitingQuestions(application)).length > 0;
      const waits = asking || reason !== "ready_to_submit";
      const stands = readyAs(yield* runsOf(application));
      yield* changeStatus(application, waits ? "needs_you" : (stands ?? "in_progress"));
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
 * Whether the tab of `application`'s job link is the person's, as at a sign-in, so its next turn
 * starts with their Hand back alone and never with a message.
 */
export const waitsForHandBack = (application: number) =>
  Effect.map(runsOf(application), pageWaitsAfter);

/**
 * The address of the page `application`'s last site card asked about, when the person said it is
 * not the employer's site. A no to a job board or a frame refuses no employer's page.
 */
export const refusedSite = (application: number) =>
  Effect.map(runsOf(application), (runs) => {
    const events = runs.flatMap((run) => run.events);
    const asked = events.findLastIndex((event) => event.kind === "site" && !event.framed);
    const card = events[asked];
    if (card?.kind !== "site" || card.board === true) return undefined;
    const answer = events.slice(asked).find((event) => event.kind === "siteAnswer");
    return answer?.kind === "siteAnswer" && !answer.confirmed ? card.address : undefined;
  });

/** Whether `event` says of the form that something was filled in, or that it is ready. */
const onForm = (event: RunEvent): boolean =>
  event.kind === "filled" ||
  event.kind === "attached" ||
  (event.kind === "handoff" && event.reason === "ready_to_submit");

/**
 * Notes on the last run of `application` that its form's page is gone, once for each form, so what
 * was filled there counts no more and its handoff stands no more. A fill notes it as it takes a tab
 * that does not hold the form.
 */
export const noteFormGone = (application: number) =>
  Effect.gen(function* () {
    const runs = yield* runsOf(application);
    const last = runs.at(-1);
    const since = onThisForm(runs.flatMap((run) => run.events));
    if (last === undefined || !since.some(onForm)) return;
    yield* append(last.id, [{ kind: "formGone", at: yield* now }]);
  });

/**
 * Notes, as the app starts, each form that waited as ready when it closed: the page went with it, so
 * the form waits on the person to have it filled or opened again. An application keeps its place in
 * the list, as nothing about it is news.
 */
export const noteClosedPages = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const noting = Effect.gen(function* () {
    const rows = yield* sql<{ id: number }>`
      SELECT id FROM applications WHERE ${sql.in("status", AT_WORK)}
    `;
    for (const { id } of rows) {
      const runs = yield* runsOf(id);
      if (byHand(runs) || readyAs(runs) !== "ready") continue;
      const handed = runs.findLast(({ events }) => events.some(({ kind }) => kind === "handoff"));
      if (handed === undefined) continue;
      yield* append(handed.id, [{ kind: "pageClosed", at: yield* now }]);
      yield* sql`UPDATE applications SET status = 'needs_you' WHERE id = ${id} AND status = 'ready'`;
    }
  });
  yield* sql.withTransaction(noting);
});

/** Whether the fill of `application` may start over: its form was ready, and none of it was sent. */
const startsOver = (application: number, runs: readonly StoredRun[]) =>
  Effect.gen(function* () {
    if (!AT_WORK.includes(yield* statusOf(application))) return false;
    if (yield* closedBeforeApplying(application)) return false;
    if (byHand(runs) || questionWaits(runs) || !readyStands(runs)) return false;
    // Another application for the job holds this one back until the person says to go on.
    return (yield* forkHold(application)) === undefined;
  });

/**
 * The person's word to fill again the form of `application`, handed over as ready on a page that is
 * gone, as after the app closed. The fill is due from then on. Gives false, and changes nothing,
 * while a turn works, and where no such form waits or one of it may have been sent, as filling it
 * again could send the application twice.
 */
export const fillAgain = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const filling = Effect.gen(function* () {
      const runs = yield* runsOf(application);
      if (runs.length === 0 || runs.at(-1)?.state === "working") return false;
      const events = runs.flatMap((run) => run.events);
      const ready = events.findLastIndex((event) => event.kind === "handoff");
      if (maybeSentIn(events.slice(ready + 1))) return false;
      const due = (yield* dueTurn(application)) === "fill";
      if (!due && !(yield* startsOver(application, runs))) return false;
      if (due) return true;
      yield* noteFormGone(application);
      yield* changeStatus(application, "in_progress");
      return true;
    });
    return yield* sql.withTransaction(filling);
  });

/**
 * The person's Hand back: the turn goes on, so an application that waited on them after a handoff
 * is in progress again. A form ready to submit stays ready.
 */
export const handBack = (application: number) =>
  changeStatus(application, "in_progress", ["needs_you"]);
