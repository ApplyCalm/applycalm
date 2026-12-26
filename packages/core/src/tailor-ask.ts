// The person's comments on the changes a tailoring turn proposed (docs/T3_FEATURES.md §6): they
// ask the agent to propose its changes again. T3 Code sends comments on a diff the same way, each
// with the lines it is about. They stay out of the messages, which a later turn trusts as the
// person's own words: a line they comment on is the agent's.
import { Clock, Data, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK, statusOf } from "./applications.ts";
import { keptOff } from "./page-waits.ts";
import { closedBeforeApplying } from "./postings.ts";
import type { NewRunEvent } from "./run-events.ts";
import { changeStatus, rewriteEvents } from "./runs.ts";
import { keepDecision, keptOf, shownTailoring, tailorings } from "./tailor.ts";

type Asked = Extract<NewRunEvent, { kind: "tailorAsked" }>;

/** The person's comments on the waiting changes, and the changes they turned off, by their place. */
export type ChangesAsk = Pick<Asked, "comments" | "dropped">;

/** No turn can answer comments now: the application is out of work, or its posting closed. */
export class NoTailoringNow extends Data.TaggedError("NoTailoringNow")<{ readonly id: number }> {}

const tailoringCanStart = (application: number) =>
  Effect.gen(function* () {
    const atWork = AT_WORK.includes(yield* statusOf(application));
    if (!atWork || (yield* closedBeforeApplying(application)))
      yield* new NoTailoringNow({ id: application });
  });

/**
 * Keeps the person's comments on the waiting changes of `application`, which make tailoring due. The
 * changes go on waiting on the person until a turn at work reads the comments (`markAsked`).
 */
export const askForChanges = (application: number, { comments, dropped }: ChangesAsk) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const asking = Effect.gen(function* () {
      const { patches } = yield* shownTailoring(application);
      yield* tailoringCanStart(application);
      yield* keptOf(
        patches,
        comments.map(({ index }) => index),
      );
      yield* keptOf(patches, dropped);
      const at = new Date(yield* Clock.currentTimeMillis).toISOString();
      yield* keepDecision(application, { kind: "tailorAsked", comments, dropped, at });
    });
    yield* sql.withTransaction(asking);
  });

/**
 * The asks since the changes were proposed, each with its run, the last one first, while no turn
 * answered them.
 */
const unanswered = (application: number) =>
  Effect.map(tailorings(application), (past) => {
    const asks: { readonly run: number; readonly event: Asked }[] = [];
    for (const { run, event } of past) {
      if (event.kind !== "tailorAsked") break;
      asks.push({ run, event });
    }
    return asks;
  });

/**
 * Keeps which of the waiting changes are `off` now, once the person sent comments no turn has
 * answered, so the next try reads the switches as they stand, or where the changes came from a fork
 * with some off. For any others it does nothing.
 */
export const keepSwitches = (application: number, off: readonly number[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const keeping = Effect.gen(function* () {
      const [last] = yield* tailorings(application);
      if (last === undefined || keptOff(last.event) === undefined) return;
      yield* keptOf((yield* shownTailoring(application)).patches, off);
      yield* rewriteEvents(last.run, (event) => {
        if (event.kind !== last.event.kind || event.at !== last.event.at) return event;
        if (event.kind === "tailorAsked") return { ...event, offNow: off };
        if (event.kind !== "tailor" || event.brought === undefined) return event;
        return { ...event, brought: { ...event.brought, off } };
      });
    });
    yield* sql.withTransaction(keeping);
  });

/**
 * The comments of `asks`, the last on each change. One whose change is `off` now, and was on as the
 * person commented on it, asks for nothing more.
 */
const standing = (asks: readonly Asked[], off: readonly number[]): Asked["comments"] => {
  const latest = new Map<number, { comment: Asked["comments"][number]; ask: Asked }>();
  for (const ask of asks)
    for (const comment of ask.comments)
      if (!latest.has(comment.index)) latest.set(comment.index, { comment, ask });
  return [...latest.values()]
    .filter(({ comment: { index }, ask }) => !off.includes(index) || ask.dropped.includes(index))
    .map(({ comment }) => comment)
    .toSorted((one, other) => one.index - other.index);
};

/**
 * The changes the person commented on, what they asked and the changes off now, while no tailoring
 * turn has proposed others since and the person has not approved them. A turn that stopped answered
 * no comment, so the ones sent before it stay.
 */
export const askedTailoring = (application: number) =>
  Effect.gen(function* () {
    const asks = (yield* unanswered(application)).map(({ event }) => event);
    const [last] = asks;
    if (last === undefined) return undefined;
    const { patches } = yield* shownTailoring(application);
    const dropped = keptOff(last) ?? [];
    return { patches, comments: standing(asks, dropped), dropped };
  });

/**
 * Sets the status of `application` as a turn on the person's comments starts or ends with none of
 * them answered, when its changes wait on the person again. Without such comments it does nothing.
 */
export const markAsked = (application: number, status: "in_progress" | "needs_you") =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const marking = Effect.gen(function* () {
      if ((yield* unanswered(application)).length > 0) yield* changeStatus(application, status);
    });
    yield* sql.withTransaction(marking);
  });
