import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import type { Harness } from "../harness.ts";
import { type PiCommand, PiFailure, piModels, runPi } from "./client.ts";
import { names, NOTHING_TYPED, type Typed, withVariables } from "../typed.ts";
import { decidedBy, piCommand, type PiSetup, typedFor, valueOf } from "./lockdown.ts";
import { piThinkingLevels } from "./model-options.ts";
import { piOwnSetup } from "./own-setup.ts";

export { PiFailure, type PiSetup };
type Env = Readonly<Record<string, string>>;
const providers = new Map([
  ["openai", "OPENAI_API_KEY"],
  ["anthropic", "ANTHROPIC_API_KEY"],
  ["mistral", "MISTRAL_API_KEY"],
]);
const valid = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,160}$/u;

const keyNames = new Set(providers.values());

export function withoutPiKeys(env: Readonly<Record<string, string>>) {
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => !keyNames.has(name.toUpperCase())),
  );
}

export function selectedKey(provider: string, env: Env) {
  const name = providers.get(provider);
  if (!name) return undefined;
  const value = env[name]?.trim();
  return value ? { [name]: value } : undefined;
}

// Remove the keys from this app process before it starts workers or other providers.
export function takePiKeys(
  env: Record<string, string | undefined>,
  platform: NodeJS.Platform = process.platform,
): Record<string, string> {
  const keys: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    const key = platform === "win32" ? name.toUpperCase() : name;
    if (!keyNames.has(key)) continue;
    delete env[name];
    if (value?.trim()) keys[key] = value.trim();
  }
  return keys;
}

/** The keys of the person's computer, with those they typed in Settings over them. */
export const keysOf = (
  env: Env,
  typed: Typed["variables"] = {},
  platform: NodeJS.Platform = process.platform,
): Env => withVariables(env, typed, platform);

/**
 * The key a run gets: the one of the `picked` provider, or of the one the typed arguments name.
 * Undefined says it has none, though it needs one.
 */
export function runKeys(typed: Typed, picked: string, keys: Env): Env | undefined {
  const { args } = typedFor({ typed });
  const model = valueOf(args, "--model");
  const prefix = model?.includes("/") === true ? model.split("/")[0] : undefined;
  const provider = valueOf(args, "--provider") ?? prefix ?? (model ? undefined : picked);
  // Pi looks for a model with no provider among all it knows.
  if (provider === undefined)
    return Object.assign({}, ...[...providers.keys()].map((id) => selectedKey(id, keys)));
  const ours = providers.has(provider) && !names(args, "--api-key");
  return selectedKey(provider, keys) ?? (ours ? undefined : {});
}

export const inspectPi = (setup: PiSetup, computer: Env, runs: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const env = keysOf(computer, setup.typed?.variables);
      const enabled = [...providers.keys()].filter((provider) => selectedKey(provider, env));
      if (!enabled.length) return [];
      const cwd = yield* Effect.acquireRelease(
        Effect.promise(() => mkdtemp(join(runs, "pi-"))),
        (dir) => Effect.promise(() => rm(dir, { recursive: true, force: true })),
      );
      const command = yield* Effect.tryPromise({
        try: () => piCommand(setup, cwd),
        catch: () => new PiFailure({ step: "config" }),
      });
      // Pi's offline catalog only needs to know which keys are present.
      const keys = Object.fromEntries(
        [...providers]
          .filter(([provider]) => enabled.includes(provider))
          .map(([, name]) => [name, "offline-catalog"]),
      );
      const models = yield* piModels({ ...command, env: { ...command.env, ...keys } }).pipe(
        Effect.timeoutOrElse({
          duration: "20 seconds",
          orElse: () => Effect.fail(new PiFailure({ step: "models" })),
        }),
      );
      return models
        .filter((m) => enabled.includes(m.provider) && valid.test(m.id))
        .map((m) => ({
          id: m.provider + "/" + m.id,
          name: m.provider + " / " + m.name,
          reasoningEfforts: piThinkingLevels(m),
        }));
    }),
  );

export function piHarness(
  setup: PiSetup | undefined,
  env: Env,
  model: string,
  effort?: string,
): Harness<PiFailure> {
  return {
    runSearch: () => Effect.fail(new PiFailure({ step: "link" })),
    runTurn: (turn) =>
      Effect.gen(function* () {
        const [provider, id, extra] = model.split("/");
        if (!provider || !providers.has(provider) || !id || !valid.test(id) || extra !== undefined)
          return yield* Effect.fail(new PiFailure({ step: "selection" }));
        const typed = setup?.typed ?? NOTHING_TYPED;
        const keys = runKeys(typed, provider, keysOf(env, typed.variables));
        // With the person's own setup Pi can be signed in by itself.
        if (!keys && !setup?.ownSetup)
          return yield* Effect.fail(new PiFailure({ step: "sign-in" }));
        if (!setup) return yield* Effect.fail(new PiFailure({ step: "missing" }));
        const selected = { provider, id };
        const decided = decidedBy(typedFor(setup));
        const command = yield* Effect.tryPromise({
          try: (): Promise<PiCommand> =>
            setup.ownSetup
              ? piOwnSetup({ setup, turn, selected, effort })
              : piCommand(setup, turn.cwd, { turn, selected }),
          catch: () => new PiFailure({ step: "config" }),
        });
        return yield* runPi(
          { ...command, env: { ...command.env, ...keys } },
          turn,
          decided.model ? undefined : selected,
          decided.effort ? undefined : effort,
        );
      }),
  };
}
