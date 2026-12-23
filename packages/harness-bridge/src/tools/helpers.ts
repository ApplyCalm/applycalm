// Helper agent and user-note MCP tools (ARCHITECTURE §3.6-3.7): ac_send_to_user, ac_delegate,
// and ac_task_status, plus the read-only tool server scope given to a helper session. A change
// here is the owner's to read line by line (AGENTS.md, rule 28).
import { addRunEvent, atWork, RunEnded, RunNotFound } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Layer, Schema } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";
import { profileHandlers, ProfileToolkit } from "./profile.ts";
import { type RunScope, serveTools, type ToolServer } from "./server.ts";

const ToolFailure = Schema.Struct({ message: Schema.String });
/** `waitingForPerson` is a helper that starts once the person agrees to its provider. */
const HelperStatus = Schema.Literals(["waitingForPerson", "working", "ended", "failed"]);
/** The id of a provider, a model or a level, as the app names it in a refusal. */
const named = (longest: number, description: string) =>
  Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(longest)).annotate({ description });

const SendToUser = Tool.make("ac_send_to_user", {
  description:
    "Show the person a note, draft, or update in the thread feed right away while your turn continues. Use plain text in the person's language.",
  parameters: Schema.Struct({
    message: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4000)),
  }),
  success: Schema.Struct({ sent: Schema.Literal(true) }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

const Delegate = Tool.make("ac_delegate", {
  description:
    "Ask a read-only helper agent to review a CV draft, draft a cover note, or double-check facts against the profile. The helper has no browser tools and cannot modify workspace records. It runs on your own provider and model. You may name another provider the person added to their menu, and a model and effort level it offers; a refusal lists the ones you can use. The person must agree before a new provider gets the application's details. Until then the status is waitingForPerson, so go on with your work. Poll its result with ac_task_status.",
  parameters: Schema.Struct({
    task: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4000)),
    harness: Schema.optionalKey(named(64, "The provider's id. Leave it out to use your own.")),
    model: Schema.optionalKey(named(128, "The model's id at that provider.")),
    effort: Schema.optionalKey(named(32, "A reasoning level that model offers.")),
  }),
  success: Schema.Struct({
    taskId: Schema.Int,
    status: HelperStatus,
  }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

const TaskStatus = Tool.make("ac_task_status", {
  description:
    "Check the progress or final text result of a helper agent started by this run with ac_delegate.",
  parameters: Schema.Struct({
    taskId: Schema.Int.check(Schema.isGreaterThan(0)),
  }),
  success: Schema.Struct({
    taskId: Schema.Int,
    status: HelperStatus,
    result: Schema.NullOr(Schema.String),
  }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

/** The note a turn shows the person, which a first turn has. */
export const NoteToolkit = Toolkit.make(SendToUser);
/**
 * The tools that start a helper and read its answer. A helper reads the profile, so only a turn
 * with no browser has them: the fit turn, as the owner chose on 2026-12-08.
 */
export const DelegateToolkit = Toolkit.make(Delegate, TaskStatus);

export interface DelegateInput {
  readonly task: string;
  readonly harness?: string | undefined;
  readonly model?: string | undefined;
  readonly effort?: string | undefined;
}

export type DelegateReply =
  | { readonly ok: true; readonly taskId: number; readonly status: typeof HelperStatus.Type }
  | { readonly ok: false; readonly message: string };

export type HelperStatusReply =
  | {
      readonly ok: true;
      readonly taskId: number;
      readonly status: typeof HelperStatus.Type;
      readonly result: string | null;
    }
  | { readonly ok: false; readonly message: string };

/** Host callbacks that run and inspect read-only helper sessions scoped to one parent run. */
export interface HelperRunner {
  readonly delegate: (input: DelegateInput) => Promise<DelegateReply>;
  readonly status: (taskId: number) => Promise<HelperStatusReply>;
}

const SENT: { readonly sent: true } = { sent: true };

/** Maximum notes ac_send_to_user can post in a single run, preventing feed flooding. */
export const MAX_USER_NOTES_PER_RUN = 20;

const runEndedFailure = (error: unknown) => {
  if (error instanceof RunEnded || error instanceof RunNotFound) {
    return Effect.fail({ message: "This run has already ended." });
  }
  return Effect.die(error);
};

/** The handler of ac_send_to_user on one run. */
const noteHandlers = (run: number, notified: () => void) =>
  NoteToolkit.toLayer(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      let sentNotes = 0;
      return {
        ac_send_to_user: ({ message }) => {
          if (sentNotes >= MAX_USER_NOTES_PER_RUN) {
            return Effect.fail({
              message: `This run already posted the limit of ${MAX_USER_NOTES_PER_RUN} user notes.`,
            });
          }
          sentNotes += 1;
          return addRunEvent(run, { kind: "agent", text: message }).pipe(
            Effect.provideService(SqlClient.SqlClient, sql),
            Effect.tap(() => Effect.sync(notified)),
            Effect.as(SENT),
            Effect.catch(runEndedFailure),
          );
        },
      };
    }),
  );

/** Handlers for ac_delegate and ac_task_status on one parent run. */
const delegateHandlers = (run: number, runner: HelperRunner) =>
  DelegateToolkit.toLayer(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const checkOpen = atWork(run).pipe(
        Effect.provideService(SqlClient.SqlClient, sql),
        Effect.catch(runEndedFailure),
      );
      return {
        ac_delegate: (input) =>
          checkOpen.pipe(
            Effect.andThen(() => Effect.promise(() => runner.delegate(input))),
            Effect.flatMap((reply) =>
              reply.ok
                ? Effect.succeed({ taskId: reply.taskId, status: reply.status })
                : Effect.fail({ message: reply.message }),
            ),
          ),
        ac_task_status: ({ taskId }) =>
          checkOpen.pipe(
            Effect.andThen(() => Effect.promise(() => runner.status(taskId))),
            Effect.flatMap((reply) =>
              reply.ok
                ? Effect.succeed({
                    taskId: reply.taskId,
                    status: reply.status,
                    result: reply.result,
                  })
                : Effect.fail({ message: reply.message }),
            ),
          ),
      };
    }),
  );

/** MCP registration layer for ac_send_to_user, reusing an existing `SqlClient` layer. */
export const noteRegistration = (run: number, notified: () => void) =>
  McpServer.toolkit(NoteToolkit).pipe(Layer.provide(noteHandlers(run, notified)));

/** MCP registration layer for ac_delegate and ac_task_status, reusing a `SqlClient` layer. */
export const delegateRegistration = (run: number, runner: HelperRunner) =>
  McpServer.toolkit(DelegateToolkit).pipe(Layer.provide(delegateHandlers(run, runner)));

/** Standalone MCP registration layer for helper tools with its own `storageLayer`. */
export const helperTools = (
  { folder, run }: RunScope,
  runner: HelperRunner,
  notified: () => void,
) =>
  Layer.mergeAll(noteRegistration(run, notified), delegateRegistration(run, runner)).pipe(
    Layer.provide(Layer.orDie(storageLayer(folder))),
  );

/**
 * Read-only MCP tool server for a helper session (ARCHITECTURE §3.7): exposes only profile read
 * tools, with no browser tools, no workspace write tools, and no nested ac_delegate.
 */
export function startHelperSessionTools(
  folder: string,
  answered?: () => void,
): Promise<ToolServer> {
  const registrations = McpServer.toolkit(ProfileToolkit).pipe(
    Layer.provide(profileHandlers),
    Layer.provide(Layer.orDie(storageLayer(folder))),
  );
  return serveTools(registrations, answered);
}
