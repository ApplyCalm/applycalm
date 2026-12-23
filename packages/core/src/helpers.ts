// Handover briefs and helper agent run lifecycle (ARCHITECTURE §3.7).
import { basename } from "node:path";
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import {
  ApplicationNotFound,
  ApplicationRoute,
  ApplicationStatus,
  storedRoute,
} from "./applications.ts";
import { everyCv } from "./cvs.ts";
import { messagesOf } from "./messages.ts";
import { givenAnswers, waitingQuestions } from "./questions.ts";
import { isKnownEvent, type RunEvent, SavedEventsJson } from "./run-events.ts";
import { confirmedHosts, rewrite, RunEnded, RunNotFound, runsOf, RunState } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** Maximum helper runs allowed per parent run, preventing unbounded delegation fan-out. */
export const MAX_HELPERS_PER_RUN = 5;

const MAX_RECENT_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 500;

/** A helper run may not spawn another helper run (no nested delegation). */
export class NestedHelperRefused extends Data.TaggedError("NestedHelperRefused")<{
  readonly parentRunId: number;
}> {}

/** The parent run already spawned the maximum number of helper runs. */
export class HelperLimitReached extends Data.TaggedError("HelperLimitReached")<{
  readonly parentRunId: number;
  readonly limit: number;
}> {}

/** No helper run with `helperRunId` exists for `parentRunId`. */
export class HelperNotFound extends Data.TaggedError("HelperNotFound")<{
  readonly helperRunId: number;
}> {}

/** Compact summary handed to a helper session or a new provider session (ARCHITECTURE §3.7). */
export const HandoverBrief = Schema.Struct({
  applicationId: Schema.Int,
  company: Schema.NullOr(Schema.String),
  roleTitle: Schema.NullOr(Schema.String),
  sourceUrl: Schema.NullOr(Schema.String),
  route: Schema.NullOr(ApplicationRoute),
  status: ApplicationStatus,
  approvedCv: Schema.NullOr(
    Schema.Struct({
      id: Schema.Int,
      name: Schema.String,
      file: Schema.String,
    }),
  ),
  confirmedSites: Schema.Array(Schema.String),
  answeredQuestions: Schema.Array(
    Schema.Struct({
      question: Schema.String,
      answer: Schema.String,
    }),
  ),
  openQuestions: Schema.Array(Schema.String),
  recentMessages: Schema.Array(
    Schema.Struct({
      who: Schema.Literals(["user", "agent"]),
      text: Schema.String,
    }),
  ),
});
export type HandoverBrief = typeof HandoverBrief.Type;

const HandoverBriefJson = Schema.fromJsonString(HandoverBrief);

const AppBriefRow = Schema.Struct({
  id: Schema.Int,
  company: Schema.NullOr(Schema.String),
  roleTitle: Schema.NullOr(Schema.String),
  sourceUrl: Schema.NullOr(Schema.String),
  route: Schema.NullOr(ApplicationRoute),
  status: ApplicationStatus,
  cvId: Schema.NullOr(Schema.Int),
});

const clip = (text: string): string => {
  const chars = Array.from(text);
  return chars.length > MAX_MESSAGE_CHARS
    ? `${chars.slice(0, MAX_MESSAGE_CHARS - 1).join("")}…`
    : text;
};

/** Builds a compact handover brief from durable workspace state (no raw tool logs or reasoning). */
export const buildHandoverBrief = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findApp = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: AppBriefRow,
      execute: (key) => sql`
        SELECT id, company, role_title AS roleTitle, source_url AS sourceUrl, ${storedRoute(sql)} AS route, status,
          cv_id AS cvId
        FROM applications WHERE id = ${key}
      `,
    });
    const found = yield* findApp(application);
    if (Option.isNone(found)) return yield* new ApplicationNotFound({ id: application });
    const app = found.value;
    const runs = yield* runsOf(application);
    const cvs = yield* everyCv;
    const approved = runs
      .flatMap((run) => run.events)
      .flatMap((event) => (event.kind === "tailorApproved" ? [event] : []))
      .at(-1);
    const cvName = app.cvId === null ? undefined : cvs.find((cv) => cv.id === app.cvId)?.name;
    const approvedCv =
      approved !== undefined && app.cvId !== null && cvName !== undefined
        ? { id: app.cvId, name: cvName, file: basename(approved.file) }
        : null;
    const confirmedSites = yield* confirmedHosts(application);
    const answeredQuestions = yield* givenAnswers(application);
    const openQuestions = (yield* waitingQuestions(application)).map((q) => q.question);
    const userMessages = (yield* messagesOf(application)).map((m) => ({
      at: m.sentAt,
      who: "user" as const,
      text: clip(m.text),
    }));
    const agentMessages = runs
      .flatMap((run) => run.events)
      .flatMap((event) =>
        event.kind === "agent"
          ? [{ at: event.at, who: "agent" as const, text: clip(event.text) }]
          : [],
      );
    const recentMessages = [...userMessages, ...agentMessages]
      .toSorted((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
      .slice(-MAX_RECENT_MESSAGES)
      .map(({ who, text }) => ({ who, text }));
    return {
      applicationId: app.id,
      company: app.company,
      roleTitle: app.roleTitle,
      sourceUrl: app.sourceUrl,
      route: app.route,
      status: app.status,
      approvedCv,
      confirmedSites,
      answeredQuestions,
      openQuestions,
      recentMessages,
    } satisfies HandoverBrief;
  });

/** Saves `brief` onto run `runId` (`agent_runs.handover_brief_json`). */
export const saveHandoverBrief = (runId: number, brief: HandoverBrief) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ id: number }>`SELECT id FROM agent_runs WHERE id = ${runId}`;
    if (rows.length === 0) {
      yield* new RunNotFound({ id: runId });
      return;
    }
    const serialized = JSON.stringify(brief);
    yield* sql`UPDATE agent_runs SET handover_brief_json = ${serialized} WHERE id = ${runId}`;
  });

/** Reads the saved handover brief of run `runId`, or `null` when none was saved. */
export const readHandoverBrief = (runId: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ brief: Schema.NullOr(HandoverBriefJson) }),
      execute: (key) => sql`
        SELECT handover_brief_json AS brief FROM agent_runs WHERE id = ${key}
      `,
    });
    const found = yield* find(runId);
    if (Option.isNone(found)) return yield* new RunNotFound({ id: runId });
    return found.value.brief;
  });

export interface NewHelperRun {
  readonly harness: string;
  readonly modelLabel?: string | undefined;
  /** What the helper was asked to do, which the feed shows. */
  readonly task?: string | undefined;
}

/**
 * The first event a helper's run is saved with. It is no event of a feed, so an application's own
 * runs never hold one, and a build from before it leaves it as saved.
 */
const TaskGiven = Schema.Struct({
  kind: Schema.Literal("helperTask"),
  task: Schema.String,
  at: Schema.String,
});
const isTask = Schema.is(TaskGiven);

/** Why a helper failed: it ran out of time, or its AI ended without an answer. */
export const HelperFailure = Schema.Literals(["outOfTime", "noAnswer"]);
export type HelperFailure = typeof HelperFailure.Type;

/** Kept with a failed helper, as `TaskGiven` is with every one. */
const Failed = Schema.Struct({
  kind: Schema.Literal("helperFailed"),
  why: HelperFailure,
  at: Schema.String,
});
const isFailure = Schema.is(Failed);

const ParentRow = Schema.Struct({
  id: Schema.Int,
  applicationId: Schema.Int,
  state: RunState,
  parentRunId: Schema.NullOr(Schema.Int),
});

/**
 * Starts a child helper run under `parentRunId`. Refuses ended parents, nested delegation from a
 * helper run, and exceeding `MAX_HELPERS_PER_RUN`.
 */
export const startHelperRun = (parentRunId: number, input: NewHelperRun) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const started = yield* now;
    const creating = Effect.gen(function* () {
      const findParent = SqlSchema.findOneOption({
        Request: Schema.Int,
        Result: ParentRow,
        execute: (key) => sql`
          SELECT id, application_id AS applicationId, state, parent_run_id AS parentRunId
          FROM agent_runs WHERE id = ${key}
        `,
      });
      const parentOpt = yield* findParent(parentRunId);
      if (Option.isNone(parentOpt)) return yield* new RunNotFound({ id: parentRunId });
      const parent = parentOpt.value;
      if (parent.state !== "working") return yield* new RunEnded({ id: parentRunId });
      if (parent.parentRunId !== null) return yield* new NestedHelperRefused({ parentRunId });
      const [counted] = yield* sql<{ count: number }>`
        SELECT COUNT(*) AS count FROM agent_runs WHERE parent_run_id = ${parentRunId}
      `;
      if ((counted?.count ?? 0) >= MAX_HELPERS_PER_RUN) {
        return yield* new HelperLimitReached({ parentRunId, limit: MAX_HELPERS_PER_RUN });
      }
      const { task } = input;
      const given: (typeof TaskGiven.Type)[] =
        task === undefined ? [] : [{ kind: "helperTask", task, at: started }];
      const insert = SqlSchema.findOne({
        Request: Schema.Void,
        Result: Schema.Struct({ id: Schema.Int }),
        execute: () => sql`
          INSERT INTO agent_runs ${sql.insert({
            application_id: parent.applicationId,
            harness_id: input.harness,
            model_label: input.modelLabel ?? null,
            parent_run_id: parentRunId,
            state: "working",
            events_json: JSON.stringify(given),
            started_at: started,
          })} RETURNING id
        `,
      });
      const created = yield* insert();
      return { id: created.id, applicationId: parent.applicationId };
    });
    return yield* sql.withTransaction(creating);
  });

type HelperEvents = (typeof SavedEventsJson)["Type"];

/** Moves the working helper run `id` to `state` at `at`, with `events` as its last. */
const endWith = (id: number, state: "ended" | "failed", events: HelperEvents, at: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* rewrite(id, (saved) => [...saved, ...events]);
    yield* sql`
      UPDATE agent_runs SET ${sql.update({ state, ended_at: at })}
      WHERE id = ${id} AND state = 'working'
    `;
  });

/** Runs `end` at one time on helper run `helperRunId`, unless the helper is over. */
const ending = <E, R>(helperRunId: number, end: (at: string) => Effect.Effect<void, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const finishing = Effect.gen(function* () {
      const [row] = yield* sql<{ state: string }>`
        SELECT state FROM agent_runs WHERE id = ${helperRunId} AND parent_run_id IS NOT NULL
      `;
      if (row === undefined) yield* new HelperNotFound({ helperRunId });
      else if (row.state === "working") yield* end(at);
    });
    yield* sql.withTransaction(finishing);
  });

/** Ends helper run `helperRunId` if it still works, with its answer when it gave one. */
export const endHelperRun = (helperRunId: number, result = "") =>
  ending(helperRunId, (at) => {
    const answer = result.trim() === "" ? [] : [{ kind: "agent" as const, text: result, at }];
    return endWith(helperRunId, "ended", answer, at);
  });

/** Ends helper run `helperRunId` as failed if it still works, and keeps why. */
export const failHelperRun = (helperRunId: number, why: HelperFailure) =>
  ending(helperRunId, (at) =>
    endWith(helperRunId, "failed", [{ kind: "helperFailed", why, at }], at),
  );

/** What stops a helper: the person, the end of the turn that asked it, or the app's quit. */
export type HelperStop = "byPerson" | "stopped" | "appClosed";

/** Ends the working helper run `id` at `at`, keeping that it was stopped and by what. */
const cutShort = (id: number, by: HelperStop, at: string) =>
  // A quit is kept as the next start keeps a crash (resume.ts).
  endWith(
    id,
    "ended",
    by === "appClosed"
      ? [{ kind: "ended", reason: "stopped", cutOff: "agent", at }]
      : [{ kind: "ended", reason: by, at }],
    at,
  );

/** Stops helper run `helperRunId` if it still works. */
export const stopHelperRun = (helperRunId: number, by: HelperStop) =>
  ending(helperRunId, (at) => cutShort(helperRunId, by, at));

const knownOf = (saved: HelperEvents): RunEvent[] => saved.filter(isKnownEvent);

/** The answer a helper ended with, or null while it has none. */
const answerOf = (events: readonly RunEvent[]): string | null =>
  events.flatMap((event) => (event.kind === "agent" ? [event.text] : [])).at(-1) ?? null;

const endedBy = (events: readonly RunEvent[]) => events.findLast(({ kind }) => kind === "ended");

const stoppedByPerson = (events: readonly RunEvent[]): boolean => {
  const end = endedBy(events);
  return end?.kind === "ended" && end.reason === "byPerson";
};

const HelperRow = Schema.Struct({
  id: Schema.Int,
  state: RunState,
  harness: Schema.String,
  modelLabel: Schema.NullOr(Schema.String),
  events: SavedEventsJson,
});

/** Reads one helper run's status and result, strictly scoped to `parentRunId`. */
export const helperRunStatus = (parentRunId: number, helperRunId: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Void,
      Result: HelperRow,
      execute: () => sql`
        SELECT id, state, harness_id AS harness, model_label AS modelLabel, events_json AS events
        FROM agent_runs
        WHERE id = ${helperRunId} AND parent_run_id = ${parentRunId}
      `,
    });
    const found = yield* find();
    if (Option.isNone(found)) return yield* new HelperNotFound({ helperRunId });
    const row = found.value;
    const events = knownOf(row.events);
    return {
      taskId: row.id,
      status: row.state,
      harness: row.harness,
      modelLabel: row.modelLabel,
      result: answerOf(events),
      byPerson: stoppedByPerson(events),
    };
  });

/** Stops every still-working helper run belonging to `parentRunId`. Returns the count stopped. */
export const stopChildRuns = (parentRunId: number, by: HelperStop) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const ended = yield* now;
    const stopping = Effect.gen(function* () {
      const rows = yield* sql<{ id: number }>`
        SELECT id FROM agent_runs WHERE parent_run_id = ${parentRunId} AND state = 'working'
      `;
      for (const { id } of rows) {
        yield* cutShort(id, by, ended);
      }
      return rows.length;
    });
    return yield* sql.withTransaction(stopping);
  });

/**
 * How a helper stands: at work, finished, failed, stopped by the person, stopped as the turn that
 * asked it ended, or cut off as the app closed. `unknown` is over, and nothing kept says how.
 */
export const HelperState = Schema.Literals([
  "working",
  "finished",
  "failed",
  "byPerson",
  "turnEnded",
  "appClosed",
  "unknown",
]);
export type HelperState = typeof HelperState.Type;

function helperState(state: typeof RunState.Type, saved: HelperEvents): HelperState {
  const events = knownOf(saved);
  const end = endedBy(events);
  if (state === "working") return "working";
  if (end !== undefined && "cutOff" in end) return "appClosed";
  if (stoppedByPerson(events)) return "byPerson";
  if (end !== undefined) return "turnEnded";
  if (state === "failed") return "failed";
  // An earlier build kept no task and no stop, so a helper it cut off looks like a silent one.
  return saved.some(isTask) || answerOf(events) !== null ? "finished" : "unknown";
}

const HelperOfRow = Schema.Struct({
  id: Schema.Int,
  run: Schema.Int,
  state: RunState,
  startedAt: Schema.String,
  endedAt: Schema.NullOr(Schema.String),
  events: SavedEventsJson,
});

/**
 * The helpers of `application`, the first first, each with the run that asked it. A helper kept
 * before its task was saved has a null task, and one that failed before `why` was has a null `why`.
 */
export const helpersOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: HelperOfRow,
      execute: (key) => sql`
        SELECT id, parent_run_id AS run, state, started_at AS startedAt, ended_at AS endedAt,
          events_json AS events
        FROM agent_runs WHERE application_id = ${key} AND parent_run_id IS NOT NULL ORDER BY id
      `,
    });
    return (yield* findAll(application)).map(({ events, state, ...helper }) => ({
      ...helper,
      task: events.find(isTask)?.task ?? null,
      state: helperState(state, events),
      why: events.find(isFailure)?.why ?? null,
      result: answerOf(knownOf(events)),
    }));
  });
