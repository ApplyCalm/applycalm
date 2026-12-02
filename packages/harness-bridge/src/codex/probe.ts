// What ApplyCalm reads of the person's Codex before a locked run, as T3 Code's provider probe
// does: that it is the version the lockdown was probed on, that it is signed in, and the model it
// runs (ARCHITECTURE §3.4). The probe makes the handshake and asks; it starts no thread.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Data, Effect, Schema } from "effect";
import { CLIENT_INFO, type CodexClient, initialize } from "./client.ts";

/** The Codex version whose lockdown was probed. Another one is refused. */
export const PINNED_VERSION = "0.173.0";

/** No Codex program ran from the PATH the run gives it. */
export class CodexNotFound extends Data.TaggedError("CodexNotFound")<{
  readonly message: string;
}> {}

/** The Codex found is not the version whose lockdown was probed. */
export class CodexNotPinned extends Data.TaggedError("CodexNotPinned")<{
  readonly found: string;
}> {}

/** The person's Codex has no sign-in, so a run could not reach a model. */
export class CodexSignedOut extends Data.TaggedError("CodexSignedOut")<{}> {}

/** Neither the person's config nor Codex's own list names a model to run. */
export class NoModel extends Data.TaggedError("NoModel")<{}> {}

/** What `codex --version` printed, such as `codex-cli 0.173.0`, checked against the pin. */
export const checkVersion = (printed: string) => {
  const found = printed.trim();
  return found === `codex-cli ${PINNED_VERSION}`
    ? Effect.void
    : Effect.fail(new CodexNotPinned({ found }));
};

/** Runs `codex --version` and fails unless it is the pinned version. */
export const pinnedCodex = (program: string, env: Readonly<Record<string, string>>) =>
  Effect.tryPromise({
    try: () => promisify(execFile)(program, ["--version"], { env }),
    catch: (error) => new CodexNotFound({ message: String(error) }),
  }).pipe(Effect.flatMap((printed) => checkVersion(printed.stdout)));

const AccountAnswer = Schema.Struct({
  account: Schema.NullOr(Schema.Struct({ type: Schema.String })),
  requiresOpenaiAuth: Schema.Boolean,
});
const ModelConfig = Schema.Struct({
  config: Schema.Struct({ model: Schema.optionalKey(Schema.NullOr(Schema.String)) }),
});
const ModelList = Schema.Struct({
  data: Schema.Array(Schema.Struct({ model: Schema.String, isDefault: Schema.Boolean })),
});

/** The model the person's config names in `cwd`, or the one Codex's own list marks its default. */
const modelOf = (client: CodexClient, cwd: string) =>
  Effect.gen(function* () {
    const read = yield* client.request("config/read", { cwd, includeLayers: false }, ModelConfig);
    const named = read.config.model ?? null;
    if (named !== null) return named;
    const listed = yield* client.request("model/list", {}, ModelList);
    const fallback = listed.data.find((model) => model.isDefault);
    if (fallback === undefined) return yield* Effect.fail(new NoModel());
    return fallback.model;
  });

/** Makes the handshake, checks the person is signed in, and answers the model a run uses. */
export const probeCodex = (client: CodexClient, cwd: string) =>
  Effect.gen(function* () {
    yield* initialize(client, CLIENT_INFO);
    const answer = yield* client.request("account/read", {}, AccountAnswer);
    if (answer.account === null && answer.requiresOpenaiAuth)
      return yield* Effect.fail(new CodexSignedOut());
    return yield* modelOf(client, cwd);
  });
