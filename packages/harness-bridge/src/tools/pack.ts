// The tool that builds a prepared pack for a job-board-only application (ARCHITECTURE §3.6, PRD
// Journey C1). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { PackInput, preparePack } from "@applycalm/core/pack";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";

/** Why the tool did nothing, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

const PackTool = Tool.make("ac_pack_prepare", {
  description:
    "Prepare the application pack for a job-board-only role after the person approved the tailored CV. Give drafted answers grounded strictly in the person's profile and saved answers (never invent facts), plus a short note in the person's language naming the tailored CV file and anything to check before applying by hand on the job board.",
  parameters: PackInput,
  success: Schema.Struct({ prepared: Schema.Literal(true), file: Schema.String }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const PackToolkit = Toolkit.make(PackTool);

const fail = (message: string) => Effect.fail({ message });

/** The handler for run `run` in workspace `folder`, writing `pack.json` and appending its event. */
export const packHandlers = (folder: string, run: number) =>
  PackToolkit.toLayer(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return {
        ac_pack_prepare: (input) =>
          preparePack(folder, run, input).pipe(
            Effect.provideService(SqlClient.SqlClient, sql),
            Effect.map(({ file }) => ({ prepared: true as const, file })),
            Effect.catchTags({
              WrongRoute: ({ actual }) =>
                fail(`This application is routed as ${actual ?? "unrouted"}, not board_only.`),
              CvNotApproved: () =>
                fail("Approve the tailored CV before preparing the application pack."),
              AlreadyPrepared: () => fail("An application pack is already saved for this role."),
              UnsafePath: () => fail("Could not verify a safe folder for the application pack."),
            }),
            Effect.orDie,
          ),
      };
    }),
  );
