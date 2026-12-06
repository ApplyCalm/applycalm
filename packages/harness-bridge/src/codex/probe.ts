// What ApplyCalm reads of the person's Codex before a locked run, as T3 Code's provider probe
// does: that Codex runs, that it is signed in, and the model it runs (ARCHITECTURE §3.4).
// The probe accepts any Codex version (owner, 2026-12-06) and starts no thread.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Data, Effect, Schema } from "effect";
import { CLIENT_INFO, type CodexClient, initialize } from "./client.ts";

/** No Codex program ran from the PATH or path the run gives it. */
export class CodexNotFound extends Data.TaggedError("CodexNotFound")<{
  readonly message: string;
}> {}

/** The person's Codex has no sign-in, so a run could not reach a model. */
export class CodexSignedOut extends Data.TaggedError("CodexSignedOut")<{}> {}

/** Neither the person's config nor Codex's own list names a model to run. */
export class NoModel extends Data.TaggedError("NoModel")<{}> {}

/** Reads the version label from `codex --version`, such as `codex-cli 0.174.0` -> `0.174.0`. */
export const parseCodexVersion = (printed: string): string =>
  printed.trim().replace(/^codex-cli(?:\s+|$)/i, "");

/** Runs `codex --version` and accepts any installed version. Fails only if Codex cannot run. */
export const codexInstalled = (program: string, env: Readonly<Record<string, string>>) =>
  Effect.tryPromise({
    try: () => promisify(execFile)(program, ["--version"], { env, timeout: 5000 }),
    catch: (error) => new CodexNotFound({ message: String(error) }),
  }).pipe(Effect.map((printed) => parseCodexVersion(printed.stdout)));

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
