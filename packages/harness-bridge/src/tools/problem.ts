// The tool that tells the person of a problem with ApplyCalm's own tools (ARCHITECTURE §3.6, after
// T3 Code's t3_feedback). The agent picks from two fixed lists and writes no word, since the report
// can go to a public page. It sends and opens nothing: the person does, from the feed. A change
// here is the owner's to read line by line (AGENTS.md, rule 28).
import {
  noteProblem,
  ProblemKnown,
  PROBLEMS_PER_TURN,
  ProblemsFull,
} from "@applycalm/core/note-problem";
import { RunEnded, RunNotFound } from "@applycalm/core/runs";
import { ToolProblem } from "@applycalm/core/tool-problem";
import { Effect, Layer, Schema } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";

/** Why the tool did nothing, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

// It adds a line to the feed, so it is not read-only. Strict refuses a call with words beside the two
// choices, so the agent hears that they went nowhere.
const ProblemReport = Tool.make("ac_problem_report", {
  description: `Tell the person of a problem with ApplyCalm itself, so they can report it to the people who make it. Use it when one of ApplyCalm's tools misbehaved, or when the person asks you to report a problem with ApplyCalm. A refusal that says what to do instead is no problem, and neither is a fault of the site, the form or the person's data. You pick from two lists and write nothing: ApplyCalm words the report itself, and the person reads it and decides whether to send it. tool: the tool it is about, or other. problem: failed, when it gave an error though you used it as described; wrong_answer, when what it said does not match the page or the application; cannot, when the work needs something no tool of yours can do; unclear, when its description or its answer does not tell you what to do. Nothing is sent by this call, and you do not learn what the person chose. Go on with your work at once. A turn takes ${PROBLEMS_PER_TURN}, and an application each problem once.`,
  parameters: ToolProblem,
  success: Schema.Struct({ shown: Schema.Literal(true) }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Strict, true)
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const ProblemToolkit = Toolkit.make(ProblemReport);

const SHOWN: { readonly shown: true } = { shown: true };

const KNOWN =
  "The person has this problem in the application's feed already. Go on with your work.";
const FULL = `This turn told the person of ${PROBLEMS_PER_TURN} problems, which is the most. Go on with your work.`;

/** A refusal the agent can act on, in words for it. Any other failure is a defect. */
const refusal = (error: unknown) => {
  if (error instanceof ProblemKnown) return Effect.fail({ message: KNOWN });
  if (error instanceof ProblemsFull) return Effect.fail({ message: FULL });
  if (error instanceof RunEnded || error instanceof RunNotFound)
    return Effect.fail({ message: "This run has already ended." });
  return Effect.die(error);
};

const problemHandlers = (run: number) =>
  ProblemToolkit.toLayer(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return {
        ac_problem_report: (problem) =>
          noteProblem(run, problem).pipe(
            Effect.provideService(SqlClient.SqlClient, sql),
            Effect.as(SHOWN),
            Effect.catch(refusal),
          ),
      };
    }),
  );

/** `ac_problem_report` for run `run`, on the SQLite file the server opened. */
export const problemRegistration = (run: number) =>
  McpServer.toolkit(ProblemToolkit).pipe(Layer.provide(problemHandlers(run)));
