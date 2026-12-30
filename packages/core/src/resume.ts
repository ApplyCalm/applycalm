// What the app goes on with after a quit or a crash (ROADMAP, Phase 2), as T3 Code continues a
// thread its restart cut short (RestartContinuation.ts). The record says what is due, so nothing
// kept is done again. A turn the app can't start safely by itself waits for the person's Continue.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK } from "./applications.ts";
import { endTurn } from "./approvals.ts";
import { type DueTurn, dueTurn } from "./fit.ts";
import { limitWaits } from "./limit-waits.ts";
import { endYes } from "./limit-yes.ts";
import { lastWord, needsHandBack, saidByHand } from "./page-waits.ts";
import type { CallDid } from "./run-calls.ts";
import { leftUndone, rewrite, runsOf, type StoredRun } from "./runs.ts";
import { markAsked } from "./tailor-ask.ts";
import { waitsInLine } from "./waiting-line.ts";

/** Whose tab the last event of `run` says it was as the app closed on it, if the app cut it off. */
export function cutOff(run: Pick<StoredRun, "events"> | undefined): "agent" | "person" | undefined {
  const last = lastWord(run?.events ?? []);
  if (last?.kind !== "ended" || !("cutOff" in last)) return undefined;
  return last.cutOff === "agent" ? "agent" : "person";
}

// T3 Code's bound: a turn that keeps closing the app would otherwise start it again without end.
const MOST_IN_A_ROW = 4;
const IN_A_ROW_MS = 5 * 60_000;

/** Whether the app closed on the last runs of an application again and again within minutes. */
function keepsClosing(runs: readonly StoredRun[]): boolean {
  const since = Date.parse(runs.at(-1)?.endedAt ?? "") - IN_A_ROW_MS;
  const whole = runs.findLastIndex(
    (run) => cutOff(run) === undefined || Date.parse(run.startedAt) < since,
  );
  return runs.length - 1 - whole >= MOST_IN_A_ROW;
}

/**
 * Whether `run` left the form with the person. One ready to submit needs no Hand back, and is theirs
 * all the same. So is one held for Send it, and one they sent themselves that may have arrived.
 */
const personHas = (run: StoredRun): boolean =>
  needsHandBack(run) ||
  run.events.some(
    ({ kind }) => kind === "handoff" || kind === "maybeSent" || kind.startsWith("held"),
  );

/**
 * Whether the turn `due` may start with no press of the person's. A search waits for one, which
 * agrees to the model the page names for the person's words. A fill opens the form again, so
 * it starts only when the form was still the agent's: handed over, taken or held on its line for
 * Send it, it is the person's to go on with (ARCHITECTURE §4.3).
 */
function goesOnAlone(due: DueTurn, runs: readonly StoredRun[]): boolean {
  const last = runs.at(-1);
  if (due === "none" || due === "noCv" || due === "search") return false;
  if (cutOff(last) !== "agent" || keepsClosing(runs)) return false;
  if (due !== "fill") return true;
  return last === undefined || !personHas(last);
}

/** An application that goes on, and its job link, which one still searching has none of. */
export interface GoesOn {
  readonly application: number;
  readonly link: string | null;
}

/**
 * The applications whose turn the app closed on and that go on by themselves, in the order those
 * turns started. One settled, or snoozed now, rests until it wakes. One that waits in the line since
 * a start before waits for Continue, as every entry of it does.
 */
export const goesOn = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const at = new Date(yield* Clock.currentTimeMillis).toISOString();
  const rows = yield* sql<GoesOn>`
    SELECT a.id AS application, a.source_url AS link
    FROM applications a LEFT JOIN thread_state s ON s.application_id = a.id
    WHERE ${sql.in("a.status", AT_WORK)} AND s.settled_at IS NULL
      AND (s.snoozed_until IS NULL OR s.snoozed_until <= ${at})
    ORDER BY (SELECT MAX(id) FROM agent_runs WHERE application_id = a.id)
  `;
  const going: GoesOn[] = [];
  for (const { application, link } of rows) {
    const runs = yield* runsOf(application);
    if (cutOff(runs.at(-1)) === undefined || (yield* waitsInLine(application))) continue;
    if (goesOnAlone(yield* dueTurn(application), runs)) going.push({ application, link });
  }
  return going;
});

/** Whether a turn of any application is at work, as the workspace has it. */
export const anyAtWork = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const working = yield* sql`SELECT 1 FROM agent_runs WHERE state = 'working' LIMIT 1`;
  return working.length > 0;
});

interface WorkingRow {
  readonly id: number;
  readonly application: number;
  readonly parent: number | null;
  readonly tab: "agent" | "person";
}

/**
 * Ends every run still at work as failed, cut off as the app closed. Run it when the app starts:
 * a run the app left at work, as when it crashed mid-turn, has no turn any more. A handoff or a
 * held form says itself that the tab was the person's, and `tabWithPerson` the rest. CV changes
 * whose comments such a turn read wait on the person again.
 */
export const endWorkingRuns = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<WorkingRow>`
    SELECT id, application_id AS application, parent_run_id AS parent,
      CASE pause_reason WHEN 'person' THEN 'person' ELSE 'agent' END AS tab
    FROM agent_runs WHERE state = 'working'
  `;
  for (const { id, application, parent, tab } of rows) {
    yield* endTurn(id, "failed", { kind: "ended", reason: "stopped", cutOff: tab });
    // A helper read none of them, and the person's own can be at work with no turn.
    if (parent === null) yield* markAsked(application, "needs_you");
  }
});

const toPerson = (saved: Parameters<Parameters<typeof rewrite>[1]>[0]) =>
  saved.map((event) => ("cutOff" in event ? { ...event, cutOff: "person" } : event));

/** Leaves the last run of `application` to the person's Continue, if the app closed on it. */
export const leftToContinue = (application: number) =>
  Effect.gen(function* () {
    const last = (yield* runsOf(application)).at(-1);
    if (last !== undefined && cutOff(last) === "agent") yield* rewrite(last.id, toPerson);
  });

/**
 * Leaves every run the app closed on to the person's Continue, in a backup about to be restored. Its
 * jobs may be months old, so none may start by itself, nor at the reset of a usage limit. The events
 * are read as `goesOn` reads them, so a file another program wrote is held to it too.
 */
export const waitForContinue = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ id: number }>`SELECT id FROM agent_runs`;
  for (const { id } of rows) yield* rewrite(id, toPerson);
  for (const { application } of yield* limitWaits) yield* endYes(application);
});

/**
 * Keeps that the person has the tab on the run of `application` still at work, which may have only
 * begun or be ending: a crash before its end is kept then leaves the form to them.
 */
export const tabWithPerson = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      UPDATE agent_runs SET pause_reason = 'person'
      WHERE application_id = ${application} AND state = 'working'
    `;
  });

/**
 * Whether `application` is due a turn that never started: its first, or one its last run led to,
 * as when the app closed between the two. No run says why, so the feed offers Continue. A form's
 * fill is left out, as the browser's bar offers Hand back for it.
 */
export const leftOver = (application: number) =>
  Effect.gen(function* () {
    const last = (yield* runsOf(application)).at(-1);
    if (last !== undefined && (last.state === "working" || leftUndone(last))) return false;
    const due = yield* dueTurn(application);
    return due !== "none" && due !== "noCv" && due !== "fill";
  });

/** What the agent does in the tab. Its other calls need no page. */
const IN_THE_TAB: ReadonlySet<CallDid> = new Set<CallDid>([
  "readPage",
  "openPage",
  "type",
  "choose",
  "tick",
  "untick",
  "attach",
  "scroll",
  "pressButton",
  "pressKey",
]);

const isPlainStop = (event: StoredRun["events"][number]) =>
  event.kind === "ended" && event.reason === "byPerson" && event.sentForm !== true;

/**
 * Whether the runs of `application` left its tab to the person: the agent, the guard or their own
 * press gave it to them, or they filled its portal by hand, while a Stop alone does not. A run says
 * so after its end too, as the feed names no refused button. One that never got to the page, as when
 * it failed first or compared CVs, leaves the tab as the runs before it did.
 */
export const leftToPerson = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const given = yield* sql<{ id: number }>`
      SELECT id FROM agent_runs WHERE application_id = ${application} AND pause_reason = 'person'
    `;
    const persons = new Set(given.map(({ id }) => id));
    for (const run of (yield* runsOf(application)).toReversed()) {
      const events = run.events.filter((event) => !isPlainStop(event));
      if (persons.has(run.id) || personHas({ ...run, events }) || saidByHand(events)) return true;
      const used = events.some(
        (event) => event.kind === "call" && event.came === "done" && IN_THE_TAB.has(event.did),
      );
      if (used) return false;
    }
    return false;
  });
