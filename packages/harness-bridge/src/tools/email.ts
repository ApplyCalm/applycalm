// The tool that saves a drafted application email for an email route (ARCHITECTURE §3.6, PRD
// Journey C2). ApplyCalm never sends email itself; the person opens the draft in their own mail
// app. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import {
  AlreadyPrepared,
  CvNotApproved,
  EmailDraftInput,
  keepEmailDraft,
  UnsafePath,
  WrongRoute,
} from "@applycalm/core/pack";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";

/** Why the tool did nothing, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

const EmailTool = Tool.make("ac_email_draft", {
  description:
    "Save a drafted application email for an email-only role after the person approved the tailored CV. Pass one recipient email address from the posting, a single-line subject, and a concise body grounded strictly in the person's profile and the job. The person opens the draft in their own mail app, attaches the tailored CV, and sends it themselves.",
  parameters: EmailDraftInput,
  success: Schema.Struct({ drafted: Schema.Literal(true), file: Schema.String }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const EmailToolkit = Toolkit.make(EmailTool);

const fail = (message: string) => Effect.fail({ message });

/** A refusal the agent can act on, in words for it. Anything else, such as an ended run, dies. */
const refusal = (error: unknown) => {
  if (error instanceof WrongRoute)
    return fail(`This application is routed as ${error.actual ?? "unrouted"}, not email.`);
  if (error instanceof CvNotApproved)
    return fail("Approve the tailored CV before drafting the email.");
  if (error instanceof AlreadyPrepared)
    return fail("An email draft is already saved for this role.");
  if (error instanceof UnsafePath)
    return fail("Could not verify a safe folder for the email draft.");
  return Effect.die(error);
};

/** The handler for run `run` in workspace `folder`, writing `email.json` and appending its event. */
export const emailHandlers = (folder: string, run: number) =>
  EmailToolkit.toLayer(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return {
        ac_email_draft: (input) =>
          keepEmailDraft(folder, run, input).pipe(
            Effect.provideService(SqlClient.SqlClient, sql),
            Effect.map(({ file }) => ({ drafted: true as const, file })),
            Effect.catch(refusal),
          ),
      };
    }),
  );
