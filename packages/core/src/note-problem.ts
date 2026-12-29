// Keeps a problem the agent met with ApplyCalm's own tools in its run's feed, where the person can
// open a report of it. It asks nothing of them, and nothing is sent.
import { Clock, Data, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { append, atWork, runsOf } from "./runs.ts";
import type { ToolProblem } from "./tool-problem.ts";

/** The most problems one turn may tell of, as T3 Code shows at most three reports a turn. */
export const PROBLEMS_PER_TURN = 3;

/** The application's feed has this problem already. */
export class ProblemKnown extends Data.TaggedError("ProblemKnown")<ToolProblem> {}
/** The turn told of as many problems as it may. */
export class ProblemsFull extends Data.TaggedError("ProblemsFull")<{ readonly run: number }> {}

/** Keeps `found` in run `run`, once for its application. Answers with the application. */
export const noteProblem = (run: number, { tool, problem }: ToolProblem) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noting = Effect.gen(function* () {
      yield* atWork(run);
      const [row] = yield* sql<{ application: number }>`
        SELECT application_id AS application FROM agent_runs WHERE id = ${run}
      `;
      const runs = row === undefined ? [] : yield* runsOf(row.application);
      const told = runs.flatMap(({ id, events }) =>
        events.flatMap((event) => (event.kind === "toolProblem" ? [{ id, event }] : [])),
      );
      if (told.some(({ event }) => event.tool === tool && event.problem === problem))
        return yield* new ProblemKnown({ tool, problem });
      if (told.filter(({ id }) => id === run).length >= PROBLEMS_PER_TURN)
        return yield* new ProblemsFull({ run });
      const at = new Date(yield* Clock.currentTimeMillis).toISOString();
      return yield* append(run, [{ kind: "toolProblem", tool, problem, at }]);
    });
    return yield* sql.withTransaction(noting);
  });
