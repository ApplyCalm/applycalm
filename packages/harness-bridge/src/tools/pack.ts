// The tool that builds a prepared pack for an application the person sends by hand (ARCHITECTURE
// §3.6, PRD Journey C1). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import {
  AlreadyPrepared,
  CvNotApproved,
  PackInput,
  preparePack,
  UnsafePath,
  WrongRoute,
} from "@applycalm/core/pack";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";

/** Why the tool did nothing, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

const PackTool = Tool.make("ac_pack_prepare", {
  description:
    "Prepare the application pack for a job the person applies for by hand, on a job board or a government job portal, after they approved the tailored CV. Give drafted answers grounded strictly in the person's profile and saved answers (never invent facts), plus a short note in the person's language naming the tailored CV file and anything to check before they apply.",
  parameters: PackInput,
  success: Schema.Struct({ prepared: Schema.Literal(true), file: Schema.String }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const PackToolkit = Toolkit.make(PackTool);

const fail = (message: string) => Effect.fail({ message });

/** A refusal the agent can act on, in words for it. Anything else, such as an ended run, dies. */
const refusal = (error: unknown) => {
  if (error instanceof WrongRoute)
    return fail(`This application is routed as ${error.actual ?? "unrouted"}, not board_only.`);
  if (error instanceof CvNotApproved)
    return fail("Approve the tailored CV before preparing the application pack.");
  if (error instanceof AlreadyPrepared)
    return fail("An application pack is already saved for this role.");
  if (error instanceof UnsafePath)
    return fail("Could not verify a safe folder for the application pack.");
  return Effect.die(error);
};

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
            Effect.catch(refusal),
          ),
      };
    }),
  );
