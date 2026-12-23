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
import { agentWords } from "./message-clear.ts";
import { tellable } from "./messages.ts";
import {
  asksFor,
  givenTo,
  type HelperEvents,
  type HelperFailure,
  type HelperStop,
  isAsk,
  isFailure,
  isNo,
  isTask,
  isYes,
  type NewHelperRun,
  stopOf,
} from "./helper-events.ts";
import { givenAnswers, waitingQuestions } from "./questions.ts";
import { type AgentUsed, isKnownEvent, type RunEvent, SavedEventsJson } from "./run-events.ts";
import { confirmedHosts, rewrite, RunEnded, RunNotFound, runsOf, RunState } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** How many helpers one run may ask, preventing unbounded delegation fan-out. */
export const MAX_HELPERS_PER_RUN = 5;
/** How many helpers of one application work or wait at once, its agent's and the person's. */
export const MAX_HELPERS_AT_WORK = 5;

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

/** `MAX_HELPERS_AT_WORK` helpers of the application work already. */
export class HelpersBusy extends Data.TaggedError("HelpersBusy")<{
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
    const userMessages = (yield* tellable(application)).map((m) => ({
      at: m.sentAt,
      who: "user" as const,
      text: clip(m.text),
    }));
    const agentMessages = (yield* agentWords(application)).map(({ at, text }) => ({
      at,
      who: "agent" as const,
      text: clip(text),
    }));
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

const ParentRow = Schema.Struct({
  id: Schema.Int,
  applicationId: Schema.Int,
  state: RunState,
  parentRunId: Schema.NullOr(Schema.Int),
});

/** Fails when `parent` asked for as many helpers as it may, or its application has no place left. */
const checkLimits = (by: NewHelperRun["by"], parent: typeof ParentRow.Type) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [counted] = yield* sql<{ asked: number; working: number }>`
      SELECT
        COUNT(*) FILTER (WHERE parent_run_id = ${parent.id}
          AND json_extract(events_json, '$[0].by') IS NOT 'person') AS asked,
        COUNT(*) FILTER (WHERE state = 'working') AS working
      FROM agent_runs
      WHERE application_id = ${parent.applicationId} AND parent_run_id IS NOT NULL
    `;
    const { asked = 0, working = 0 } = counted ?? {};
    if (by !== "person" && asked >= MAX_HELPERS_PER_RUN)
      yield* new HelperLimitReached({ parentRunId: parent.id, limit: MAX_HELPERS_PER_RUN });
    if (working >= MAX_HELPERS_AT_WORK) yield* new HelpersBusy({ limit: MAX_HELPERS_AT_WORK });
  });

/**
 * Starts a child helper run under `parentRunId`. Refuses nested delegation from a helper run,
 * more helpers than `checkLimits` allows and, unless the person asks, a parent that ended.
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
      if (parent.state !== "working" && input.by !== "person")
        return yield* new RunEnded({ id: parentRunId });
      if (parent.parentRunId !== null) return yield* new NestedHelperRefused({ parentRunId });
      yield* checkLimits(input.by, parent);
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
            events_json: JSON.stringify(givenTo(input, started)),
            started_at: started,
          })} RETURNING id
        `,
      });
      const created = yield* insert();
      return { id: created.id, applicationId: parent.applicationId };
    });
    return yield* sql.withTransaction(creating);
  });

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

/** Stops helper run `helperRunId` if it still works. */
export const stopHelperRun = (helperRunId: number, by: HelperStop) =>
  ending(helperRunId, (at) => endWith(helperRunId, "ended", stopOf(by, at), at));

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

/**
 * Reads one helper run's status and result, strictly scoped to `parentRunId` and to who asked it:
 * the run's agent, unless `by` names the person, whose helper answers them alone.
 */
export const helperRunStatus = (parentRunId: number, helperRunId: number, by?: "person") =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Void,
      Result: HelperRow,
      execute: () => sql`
        SELECT id, state, harness_id AS harness, model_label AS modelLabel, events_json AS events
        FROM agent_runs
        WHERE id = ${helperRunId} AND parent_run_id = ${parentRunId}
          AND json_extract(events_json, '$[0].by') IS ${by ?? null}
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
      asking: row.state === "working" && asksFor(row.events) !== undefined,
      declined: row.events.some(isNo),
    };
  });

/** Stops every helper run `parentRunId` asked that still works. Returns the count stopped. */
export const stopChildRuns = (parentRunId: number, by: HelperStop) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const ended = yield* now;
    const stopping = Effect.gen(function* () {
      const rows = yield* sql<{ id: number }>`
        SELECT id FROM agent_runs WHERE parent_run_id = ${parentRunId} AND state = 'working'
          AND json_extract(events_json, '$[0].by') IS NOT 'person'
      `;
      for (const { id } of rows) {
        yield* endWith(id, "ended", stopOf(by, ended), ended);
      }
      return rows.length;
    });
    return yield* sql.withTransaction(stopping);
  });

/**
 * How a helper stands: waiting for the person's yes, at work, finished, failed, refused by the
 * person, stopped by them, stopped as the turn that asked it ended, or cut off as the app closed.
 * `unknown` is over, and nothing kept says how.
 */
export const HelperState = Schema.Literals([
  "asking",
  "working",
  "finished",
  "failed",
  "declined",
  "byPerson",
  "turnEnded",
  "appClosed",
  "unknown",
]);
export type HelperState = typeof HelperState.Type;

function helperState(state: typeof RunState.Type, saved: HelperEvents): HelperState {
  const events = knownOf(saved);
  const end = endedBy(events);
  if (state === "working") return asksFor(saved) === undefined ? "working" : "asking";
  if (end !== undefined && "cutOff" in end) return "appClosed";
  if (saved.some(isNo)) return "declined";
  if (stoppedByPerson(events)) return "byPerson";
  if (end !== undefined) return "turnEnded";
  if (state === "failed") return "failed";
  // An earlier build kept no task and no stop, so a helper it cut off looks like a silent one.
  return saved.some(isTask) || answerOf(events) !== null ? "finished" : "unknown";
}

/** The agent a run's first `agentUsed` names, or null. */
export function agentOf(events: readonly RunEvent[]): AgentUsed | null {
  const used = events.find((event) => event.kind === "agentUsed");
  if (used?.kind !== "agentUsed") return null;
  const { kind: _kind, at: _at, ...agent } = used;
  return agent;
}

/** Where a helper that waits for a yes would send what it is told, when it runs on Codex. */
function sendsOf(state: typeof RunState.Type, saved: HelperEvents) {
  const sends = helperState(state, saved) === "asking" ? saved.find(isAsk)?.sends : undefined;
  return sends === undefined ? {} : { sends };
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
 * The helpers of `application`, the first first, each with the run that asked it, or the last one
 * when the person asked. A null task, agent or `why` is of a helper from before that was kept.
 * `workedFrom` leaves out the wait for the person's yes, and is null for one that never got it.
 * `sends` is of a Codex that waits for that yes.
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
      ...sendsOf(state, events),
      task: events.find(isTask)?.task ?? null,
      asker: events.find(isTask)?.by ?? ("agent" as const),
      agent: agentOf(knownOf(events)),
      state: helperState(state, events),
      why: events.find(isFailure)?.why ?? null,
      workedFrom: events.some(isAsk) ? (events.find(isYes)?.at ?? null) : helper.startedAt,
      result: answerOf(knownOf(events)),
    }));
  });
