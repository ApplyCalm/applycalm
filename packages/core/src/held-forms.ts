// The forms the guard held in the person's tab, and how each ended, which the feed shows as one
// line for each tab, with Send it (ARCHITECTURE §4.4).
import { Clock, Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { statusOf } from "./applications.ts";
import { isKnownEvent, type NewRunEvent, type RunEvent } from "./run-events.ts";
import { append, changeStatus, rewrite, rewriteEvents, runsOf, type StoredRun } from "./runs.ts";

/** A form held: its id, and the site it goes to. */
export interface HeldNote {
  readonly form: string;
  readonly site: string;
  readonly at?: string;
  readonly run?: number | undefined;
  readonly working?: boolean;
}

/** How the held form `form` ended: sent after Send it, or not, and whether its site gave no answer. */
export interface HeldEnd {
  readonly form: string;
  readonly sent: boolean;
  readonly at?: string;
  readonly noAnswer?: true;
}

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** Whether an event notes that the form `form` was held, let go by Send it, or how it ended. */
const notesForm = (form: string) => (event: RunEvent) =>
  (event.kind === "held" || event.kind === "heldLetGo" || event.kind === "heldEnded") &&
  event.form === form;

/** Whether an event notes that the Send it pressed at `pressed` let the form `form` go. */
const letGoOf = (form: string, pressed: string) => (event: RunEvent) =>
  event.kind === "heldLetGo" && event.form === form && event.at === pressed;

/** Whether an event notes that one of `forms`, or any form when none is named, was let go. */
const letGoAny = (forms: readonly string[] | undefined) => (event: RunEvent) =>
  event.kind === "heldLetGo" && (forms === undefined || forms.includes(event.form));

/** The run of `runs` that noted the form `form` held. */
const runThatHeld = (runs: readonly StoredRun[], form: string) =>
  runs.find((run) => run.events.some((event) => event.kind === "held" && event.form === form));

/** Removes the notes of the held form `form`, held and ended, from the runs of `runs`. */
const dropNote = (runs: readonly StoredRun[], form: string) =>
  Effect.gen(function* () {
    const noted = notesForm(form);
    for (const run of runs.filter((each) => each.events.some(noted)))
      yield* rewriteEvents(run.id, (event) => (noted(event) ? undefined : event));
  });

/** How a note is written. */
interface Noting {
  readonly working?: boolean | undefined;
  /** A delayed hold still belongs to the run that received it, regardless of the system clock. */
  readonly run?: number | undefined;
  /** The held form whose notes go first, as the note takes its line. */
  readonly replaced?: string | undefined;
  /** The note goes on the run that noted this form held, or else on the last run. */
  readonly heldOn?: string;
  /** False when the form held is gone as its note is written, so it waits on the person no more. */
  readonly waits?: boolean;
}

/** A hold during the turn precedes its end even if the clock moved or both times match. */
const placeNote = (run: StoredRun, event: NewRunEvent, working?: boolean) => {
  if (!working || run.state === "working") return append(run.id, [event]);
  return rewrite(run.id, (saved) => {
    const later = saved.findIndex(
      (entry) => isKnownEvent(entry) && (entry.kind === "ended" || entry.kind === "provider"),
    );
    return saved.toSpliced(later < 0 ? saved.length : later, 0, event);
  });
};

/**
 * Keep the note and any change of status in one transaction. A form can end after the person
 * deleted its application, which then has nowhere to note it.
 */
const noteOn = (application: number, made: (at: string) => NewRunEvent, noting: Noting) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const writing = Effect.gen(function* () {
      const runs = yield* runsOf(application);
      const { heldOn, replaced, waits = true } = noting;
      const holding = heldOn === undefined ? undefined : runThatHeld(runs, heldOn);
      const event = made(yield* now);
      const latest = runs.at(-1);
      const run =
        noting.run === undefined
          ? (holding ?? latest)
          : runs.find((candidate) => candidate.id === noting.run);
      if (run === undefined) {
        yield* statusOf(application);
        return yield* Effect.die(new Error("No run to note the held form on."));
      }
      if (replaced !== undefined) yield* dropNote(runs, replaced);
      // A page can post after the last answer but before the next fill starts.
      const asked = run.events.some((entry) => entry.kind === "question");
      if (event.kind === "held" && run === latest && waits && asked)
        yield* changeStatus(application, "needs_you", ["in_progress"]);
      return yield* placeNote(run, event, noting.working);
    });
    yield* sql.withTransaction(writing);
  }).pipe(Effect.catchTag("ApplicationNotFound", () => Effect.void));

/**
 * Notes on the last run at the time of the hold that a page sent the form `held`. It takes the
 * line of the form `replaced` the tab held, its end included, so a page that keeps sending cannot
 * fill the feed (ARCHITECTURE §4.4). A form held after the run's last answer waits on the person,
 * unless it is gone (`waits` false) as a note kept late is written.
 */
export const noteHeld = (application: number, held: HeldNote, replaced?: string, waits = true) =>
  noteOn(
    application,
    (at) => ({ kind: "held", form: held.form, site: held.site, at: held.at ?? at }),
    { replaced, waits, run: held.run, working: held.working },
  );

/**
 * Notes how a form `application` held ended, on the run that noted it held, though a newer run
 * started since, or else on the last run.
 */
export const noteHeldEnded = (application: number, end: HeldEnd) =>
  noteOn(application, (at) => ({ kind: "heldEnded", ...end, at: end.at ?? at }), {
    heldOn: end.form,
  });

/**
 * Notes that Send it let the form `form` go, on the run that noted it held, before the form goes,
 * so a form whose site had not answered when the app quit says it had no answer (§4.4). `pressed`
 * is when Send it was pressed, which names that press to `takeBackLetGo`.
 */
export const noteLetGo = (application: number, form: string, pressed?: string) =>
  noteOn(application, (at) => ({ kind: "heldLetGo", form, at: pressed ?? at }), { heldOn: form });

/**
 * Takes back the note that the Send it pressed at `pressed` let the form `form` go, as another
 * application's turn took its tab before it went, so the form shows held, and not sent if the app
 * quits before it goes (§4.4). The note of a later press stays.
 */
export const takeBackLetGo = (application: number, form: string, pressed: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const letGo = letGoOf(form, pressed);
    const writing = Effect.gen(function* () {
      for (const run of (yield* runsOf(application)).filter((each) => each.events.some(letGo)))
        yield* rewriteEvents(run.id, (event) => (letGo(event) ? undefined : event));
    });
    yield* sql.withTransaction(writing);
  });

/**
 * Notes that the forms `forms` Send it or the person let go, or every one so far when none is
 * named, were not the application, so its other copies count them as sent no more (fork-hold.ts).
 */
export const noteNotApplication = (application: number, forms?: readonly string[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noted = letGoAny(forms);
    const writing = Effect.gen(function* () {
      for (const run of (yield* runsOf(application)).filter((each) => each.events.some(noted)))
        yield* rewriteEvents(run.id, (event) =>
          noted(event) ? { ...event, notApplication: true } : event,
        );
    });
    yield* sql.withTransaction(writing);
  });

const Held = Schema.Struct({
  form: Schema.String,
  site: Schema.String,
  at: Schema.String,
  run: Schema.optionalKey(Schema.UndefinedOr(Schema.Int)),
  working: Schema.optionalKey(Schema.Boolean),
});
const Ended = Schema.Struct({
  form: Schema.String,
  sent: Schema.Boolean,
  at: Schema.String,
  noAnswer: Schema.optionalKey(Schema.Literal(true)),
});

/** A press that let a form go: its application, its form and when it came. */
const Pressed = { application: Schema.Int, form: Schema.String, pressed: Schema.String };

/** A note the database has not kept, as a file beside it holds it until the next start. */
export const HeldRecord = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("held"),
    application: Schema.Int,
    note: Held,
    replaced: Schema.optionalKey(Schema.UndefinedOr(Schema.String)),
  }),
  Schema.Struct({ kind: Schema.Literal("ended"), application: Schema.Int, note: Ended }),
  Schema.Struct({ kind: Schema.Literal("letGo"), ...Pressed }),
  Schema.Struct({ kind: Schema.Literal("backTaken"), ...Pressed }),
]);
export type HeldRecord = typeof HeldRecord.Type;

/** Whether an event is the note `record` keeps. */
function noteOf(record: Exclude<HeldRecord, { kind: "backTaken" }>): (event: RunEvent) => boolean {
  if (record.kind === "letGo") return letGoOf(record.form, record.pressed);
  const { form, at } = record.note;
  const kind = record.kind === "held" ? "held" : "heldEnded";
  return (event) => event.kind === kind && event.form === form && event.at === at;
}

/**
 * Keeps `record` after a restart, when its form is gone from the tab. The database may have kept
 * it already, as the app can end between that and the file's change, so it is never kept twice.
 * One of an application the person removed since is left out.
 */
export const keepRecord = (record: HeldRecord) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const keeping = Effect.gen(function* () {
      const runs = yield* runsOf(record.application);
      if (runs.length === 0) return;
      if (record.kind === "backTaken") {
        yield* takeBackLetGo(record.application, record.form, record.pressed);
        return;
      }
      if (runs.some((run) => run.events.some(noteOf(record)))) return;
      if (record.kind === "letGo")
        yield* noteLetGo(record.application, record.form, record.pressed);
      else if (record.kind === "ended") yield* noteHeldEnded(record.application, record.note);
      else yield* noteHeld(record.application, record.note, record.replaced, false);
    });
    yield* sql.withTransaction(keeping);
  });
