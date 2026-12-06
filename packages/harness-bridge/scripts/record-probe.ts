// Records the probe of the person's Codex, for its tests. A person runs it by hand, with the network
// shut, so the stand-in key never leaves the machine:
//   sandbox-exec -p '(version 1)(allow default)(deny network-outbound (remote ip "*:*"))' \
//     bun packages/harness-bridge/scripts/record-probe.ts
// Codex runs from stand-in homes inside the repository, so the person's own ~/.codex is never read.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Effect, Schema } from "effect";
import { makeCodexClient } from "../src/codex/client.ts";
import { startCodex } from "../src/codex/process.ts";
import { probeCodex } from "../src/codex/probe.ts";
import { Catalog, probeLaunchArguments } from "../src/codex/lockdown.ts";
import { installedCodex, machineDetails, makeRecorder, standInEnv } from "./codex/recording.ts";

const bridge = join(import.meta.dirname, "..");
const fixtures = join(bridge, "tests", "fixtures", "codex");

/** A fresh stand-in home, signed in with a made-up API key when `key` is given. */
function standInHome(name: string, key: boolean) {
  const home = join(bridge, "tests", "runs", name);
  rmSync(home, { recursive: true, force: true });
  mkdirSync(join(home, ".codex"), { recursive: true });
  const env = standInEnv(home);
  if (key) {
    const login = spawnSync("codex", ["login", "--with-api-key"], {
      env,
      input: "sk-stand-in-not-a-key",
      encoding: "utf8",
    });
    if (login.status !== 0) throw new Error(`codex login failed: ${login.stderr}`);
  }
  return { home, env };
}

/** A model of Codex's bundled list that is not its default, so a config naming it shows. */
function otherModel(env: Readonly<Record<string, string>>, home: string): string {
  const printed = spawnSync("codex", ["debug", "models", "--bundled"], { env, cwd: home });
  const bundled = Schema.decodeUnknownSync(Schema.fromJsonString(Catalog))(String(printed.stdout));
  const slugs = bundled.models.map((model) => model["slug"]);
  const slug = slugs.find((candidate, index) => index > 0 && typeof candidate === "string");
  if (typeof slug !== "string") throw new Error("Codex's bundled list holds one model only");
  return slug;
}

/** Probes Codex in `home`, and writes what went each way to `name`. */
async function record(name: string, home: string, env: Readonly<Record<string, string>>) {
  const recorder = makeRecorder();
  const outcome = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const transport = yield* startCodex({
          program: "codex",
          args: probeLaunchArguments(),
          cwd: home,
          env,
        });
        const client = yield* makeCodexClient(recorder.watch(transport));
        return yield* Effect.result(probeCodex(client, home));
      }),
    ),
  );
  console.log(name, outcome);
  recorder.write(join(fixtures, `${name}.jsonl`), [
    [home, "/stand-in/home"],
    ...machineDetails(home),
  ]);
}

installedCodex(standInEnv(bridge));
const signedOut = standInHome("probe-signed-out", false);
await record("probe-signed-out", signedOut.home, signedOut.env);
const listed = standInHome("probe-default-model", true);
await record("probe-default-model", listed.home, listed.env);
const named = standInHome("probe-config-model", true);
const model = otherModel(named.env, named.home);
writeFileSync(join(named.home, ".codex", "config.toml"), `model = ${JSON.stringify(model)}\n`);
await record("probe-config-model", named.home, named.env);
