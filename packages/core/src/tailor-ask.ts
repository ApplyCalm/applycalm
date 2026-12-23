// The person's comments on the changes a tailoring turn proposed (docs/T3_FEATURES.md §6): they
// ask the agent to propose its changes again. T3 Code sends comments on a diff the same way, as
// words of the thread that also say where they belong.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { keepMessage } from "./messages.ts";
import type { NewRunEvent } from "./run-events.ts";
import { append, changeStatus } from "./runs.ts";
import { keptOf, shownTailoring, tailorings } from "./tailor.ts";

type Asked = Extract<NewRunEvent, { kind: "tailorAsked" }>;

/** The person's comments on the waiting changes, and the changes they turned off, by their place. */
export type ChangesAsk = Pick<Asked, "comments" | "dropped">;

/**
 * Keeps the person's comments on the waiting changes of `application`, with `message` as their
 * words in the thread, both or neither. The changes go on waiting until the agent proposes others.
 */
export const askForChanges = (application: number, ask: ChangesAsk, message: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { comments, dropped } = ask;
    const asking = Effect.gen(function* () {
      const waiting = yield* shownTailoring(application);
      yield* keptOf(
        waiting.patches,
        comments.map(({ index }) => index),
      );
      yield* keptOf(waiting.patches, dropped);
      yield* keepMessage(application, message);
      const at = new Date(yield* Clock.currentTimeMillis).toISOString();
      yield* append(waiting.run, [{ kind: "tailorAsked", comments, dropped, at }]);
      yield* changeStatus(application, "in_progress");
    });
    yield* sql.withTransaction(asking);
  });

/** The asks since the changes were proposed, the last one first, while no turn answered them. */
const unanswered = (application: number) =>
  Effect.map(tailorings(application), (past) => {
    const asks: Asked[] = [];
    for (const { event } of past) {
      if (event.kind !== "tailorAsked") break;
      asks.push(event);
    }
    return asks;
  });

/**
 * The comments of `asks`, the last on each change. One the person turned off after they commented
 * on it asks for nothing more.
 */
const standing = ([last, ...before]: readonly Asked[]): Asked["comments"] => {
  const comments = new Map(last?.comments.map(({ index, text }) => [index, text]));
  for (const ask of before)
    for (const { index, text } of ask.comments) {
      const turnedOff = last?.dropped.includes(index) === true && !ask.dropped.includes(index);
      if (!comments.has(index) && !turnedOff) comments.set(index, text);
    }
  return [...comments]
    .map(([index, text]) => ({ index, text }))
    .toSorted((one, other) => one.index - other.index);
};

/**
 * The changes the person commented on and what they asked, while no tailoring turn has proposed
 * others since and the person has not approved them. A turn that stopped answered no comment, so
 * the ones sent before it stay.
 */
export const askedTailoring = (application: number) =>
  Effect.gen(function* () {
    const asks = yield* unanswered(application);
    const [last] = asks;
    if (last === undefined) return undefined;
    const { patches } = yield* shownTailoring(application);
    return { patches, comments: standing(asks), dropped: last.dropped };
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
