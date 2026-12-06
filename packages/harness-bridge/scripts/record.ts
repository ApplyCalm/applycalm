// Records sessions with the Codex installed on this machine, for the client's tests. A person
// runs it by hand: bun packages/harness-bridge/scripts/record.ts. Codex runs from a stand-in home
// inside the repository, so the person's own ~/.codex is never read, and no model is called.
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Effect, Schema } from "effect";
import { CLIENT_INFO, type CodexClient, initialize, makeCodexClient } from "../src/codex/client.ts";
import { startCodex } from "../src/codex/process.ts";
import { installedCodex, machineDetails, makeRecorder, standInEnv } from "./codex/recording.ts";

const bridge = join(import.meta.dirname, "..");
const home = join(bridge, "tests", "runs", "codex-home");
const fixtures = join(bridge, "tests", "fixtures", "codex");

rmSync(home, { recursive: true, force: true });
mkdirSync(join(home, ".codex"), { recursive: true });
const env = standInEnv(home);
installedCodex(env);

/** Runs `body` with a client on a fresh app server, and writes what went each way to `name`. */
const record = async (
  name: string,
  body: (client: CodexClient) => Effect.Effect<unknown, unknown>,
) => {
  const recorder = makeRecorder();
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const args = ["app-server"];
        const transport = yield* startCodex({ program: "codex", args, cwd: home, env });
        yield* body(yield* makeCodexClient(recorder.watch(transport)));
      }),
    ),
  );
  // The home's path says where this repository sits on the machine that recorded it.
  recorder.write(join(fixtures, `${name}.jsonl`), [
    [home, "/stand-in/home"],
    ...machineDetails(home),
  ]);
};

await record("handshake", (client) => initialize(client, CLIENT_INFO));
await record("unknown-method", (client) =>
  initialize(client, CLIENT_INFO).pipe(
    Effect.andThen(Effect.flip(client.request("applycalm/no-such-method", {}, Schema.Unknown))),
  ),
);
