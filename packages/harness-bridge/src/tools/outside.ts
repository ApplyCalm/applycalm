// The two tools of the person's own agents outside ApplyCalm (ARCHITECTURE §3.7). They propose a job
// and read how that proposal stands, and give no way to list, search or read anything else. A
// change here is the owner's to read line by line (AGENTS.md, rule 28).
import { ApplicationStatus } from "@applycalm/core/applications";
import type { ProposedJob } from "@applycalm/core/other-applications";
import { Effect, Layer, Schema } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";
import { NAME_MOST } from "./thread-told.ts";
import { PLAIN_NAMES, plainJob } from "./threads.ts";

/** Why the tool did nothing, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

const Proposal = Schema.Int.check(Schema.isGreaterThan(0));
/** How a proposal stands: on its card, not added, deleted since, or the application's status. */
const Standing = Schema.Struct({
  proposal: Schema.Int,
  state: Schema.Union([Schema.Literals(["waitsForYes", "notAdded", "deleted"]), ApplicationStatus]),
});

const Propose = Tool.make("ac_application_propose", {
  description:
    "Propose a job to the person, when they ask you to line one up in ApplyCalm. They see a card, and nothing is added before they say yes there. waitsForYes means the card is still open: ask for its state later with the proposal number. An added application starts when the person continues it.",
  parameters: Schema.Struct({
    company: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(NAME_MOST)),
    role: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(NAME_MOST)),
    link: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(2000))).annotate({
      description: "The job's web address, when you have it.",
    }),
  }),
  success: Standing,
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

const State = Tool.make("ac_application_state", {
  description:
    "Read how a job you proposed stands, by its proposal number. waitsForYes: the person has not answered yet. notAdded: ApplyCalm did not add it. deleted: the person added it and deleted it since. Any other state is the stage the added application is at.",
  parameters: Schema.Struct({ proposal: Proposal }),
  success: Standing,
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

const OutsideToolkit = Toolkit.make(Propose, State);

/** How a proposal stands, or why there is nothing to tell, in words the agent can act on. */
export type OutsideCame = typeof Standing.Type | { readonly no: string };

/** What the app does for the agents outside it. */
export interface OutsideCalls {
  /** Shows the person the card of a job, or goes on waiting for its answer. */
  readonly propose: (job: ProposedJob, signal: AbortSignal) => Promise<OutsideCame>;
  readonly stateOf: (proposal: number) => Promise<OutsideCame>;
  /** Hears an error of the app's own, which the agent is told nothing of. */
  readonly failed: (error: unknown) => void;
}

const FAILED = "ApplyCalm could not do this. Tell the person, and don't try it again by yourself.";

const fail = (message: string) => Effect.fail({ message });

/** Runs `call`, and gives the agent what came of it or the reason it did nothing. */
const told = (calls: OutsideCalls, call: (signal: AbortSignal) => Promise<OutsideCame>) =>
  Effect.tryPromise({ try: call, catch: (error) => error }).pipe(
    Effect.catch((error) => {
      calls.failed(error);
      return Effect.succeed({ no: FAILED });
    }),
    Effect.flatMap((came) => ("no" in came ? fail(came.no) : Effect.succeed(came))),
  );

/** The two tools, which work through `calls`. */
export const outsideTools = (calls: OutsideCalls) =>
  McpServer.toolkit(OutsideToolkit).pipe(
    Layer.provide(
      OutsideToolkit.toLayer({
        ac_application_propose: ({ company, role, link }) => {
          const job = plainJob(company, role);
          if (job === undefined) return fail(PLAIN_NAMES);
          return told(calls, (signal) => calls.propose({ ...job, link }, signal));
        },
        ac_application_state: ({ proposal }) => told(calls, () => calls.stateOf(proposal)),
      }),
    ),
  );
