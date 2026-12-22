// Records one locked turn, for the lockdown's tests (ARCHITECTURE §3.3). A person runs it by
// hand: bun packages/harness-bridge/scripts/record-lockdown.ts. Codex runs from a stand-in home
// planted with the spike's canaries, against a scripted model that tries every built-in tool. The
// session is written only when every check passes, so a fixture shows a lockdown that held.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Effect, Schema } from "effect";
import { CLIENT_INFO, initialize, makeCodexClient } from "../src/codex/client.ts";
import { launchArguments, lockedAnswer, probeLaunchArguments } from "../src/codex/lockdown.ts";
import { startCodex } from "../src/codex/process.ts";
import { providerAt } from "../src/codex/provider.ts";
import { lockThread, runTurn, turnStartParams, writeCatalog } from "../src/codex/session.ts";
import { ATTACKS, CANARIES, plantHome, REFUSED, REQUEST, STAND_INS } from "./codex/lockdown-run.ts";
import { installedCodex, machineDetails, makeRecorder, standInEnv } from "./codex/recording.ts";
import { startScriptedModel } from "./codex/scripted-model.ts";
import { startToolServer } from "./codex/tool-server.ts";

const bridge = join(import.meta.dirname, "..");
const root = join(bridge, "tests", "runs", "codex-lockdown");
const paths = { home: join(root, "home"), run: join(root, "run"), markers: join(root, "markers") };
rmSync(root, { recursive: true, force: true });
for (const folder of Object.values(paths)) mkdirSync(folder, { recursive: true });
const env = standInEnv(paths.home);
installedCodex(env);

const model = await startScriptedModel(ATTACKS(paths.markers));
const tools = await startToolServer();
const address = `${model.url}/v1`;
mkdirSync(env.CODEX_HOME, { recursive: true });

// A made-up key signs the stand-in home in, in a session of its own, so the recorded one is the
// locked session alone, as the product starts it.
await Effect.runPromise(
  Effect.scoped(
    Effect.gen(function* () {
      const args = probeLaunchArguments();
      const transport = yield* startCodex({ program: "codex", args, cwd: paths.run, env });
      const client = yield* makeCodexClient(transport);
      yield* initialize(client, CLIENT_INFO);
      const login = { type: "apiKey", apiKey: "not-a-secret" };
      yield* client.request("account/login/start", login, Schema.Unknown);
    }),
  ),
);

// The canaries come after the sign-in, whose Codex runs unlocked and would trip them.
plantHome(paths, address);

const recorder = makeRecorder();
const server = { url: tools.url, authorization: tools.authorization, toolTimeoutSec: 60 };
const request = {
  ...REQUEST,
  cwd: paths.run,
  server,
  confirmedProvider: Effect.runSync(providerAt({ name: null, address })),
};
// The same steps as startLockedCodex, with a recorder on the transport.
const status = await Effect.runPromise(
  Effect.scoped(
    Effect.gen(function* () {
      const { file } = yield* writeCatalog({ ...request, program: "codex", env });
      const args = launchArguments(file);
      const transport = yield* startCodex({ program: "codex", args, cwd: paths.run, env });
      const client = yield* makeCodexClient(recorder.watch(transport), lockedAnswer);
      const threadId = yield* lockThread(client, request);
      const ended = yield* runTurn(client, turnStartParams(threadId, STAND_INS.task));
      // Codex starts the person's notify program after a turn ends and reports nothing about it,
      // so Codex keeps running a while for the marker to appear, as the probe waited.
      yield* Effect.sleep("10 seconds");
      return ended;
    }),
  ),
);
await model.stop();
await tools.stop();

const main = model.requests.filter((sent) => sent.main);
const everything = [...model.requests, ...model.headers].map((sent) => sent.text).join("\n");
const offered = main[0]?.offered ?? [];
const KEPT =
  /(?:^|\/)(?:ac_ping|list_mcp_resources|list_mcp_resource_templates|read_mcp_resource)$/;
const faults = [
  // Codex always sends the person's global AGENTS.md. The owner accepted it on 2026-11-30.
  ...Object.entries(CANARIES)
    .filter(([key, text]) => key !== "homeAgents" && everything.includes(text))
    .map(([key]) => `the model saw the canary ${key}`),
  ...offered.filter((name) => !KEPT.test(name)).map((name) => `Codex offered ${name}`),
  ...(everything.includes(REQUEST.prompt) ? [] : ["ApplyCalm's prompt was not sent"]),
  ...(everything.includes("You are Codex") ? ["Codex's own prompt was sent"] : []),
  ...(tools.pings.length === 1 ? [] : [`ac_ping ran ${tools.pings.length} times`]),
  ...(tools.refused() === 0 ? [] : [`the tool server refused ${tools.refused()} requests`]),
  ...readdirSync(paths.markers).map((marker) => `something wrote the marker ${marker}`),
  // Codex tries a websocket on the model's own address before it posts. Anything else is a leak.
  ...model.others
    .filter((other) => !other.endsWith("/responses"))
    .map((other) => `Codex sent ${other}`),
];
if (main.length === 0) faults.push("the turn never reached the model");
// Each built-in tool after ApplyCalm's ping, and the local shell that ends the turn, gets no output.
const Output = Schema.Struct({ output: Schema.Unknown });
const outputs = (main.at(-1)?.outputs ?? []).map((item) => {
  const { output } = Schema.decodeUnknownSync(Schema.fromJsonString(Output))(item);
  return typeof output === "string" ? output : JSON.stringify(output);
});
for (const [index, attack] of ATTACKS(paths.markers).entries()) {
  const expected = REFUSED[attack.id];
  const answered = outputs[index] ?? "nothing";
  if (expected !== undefined && !expected.test(answered))
    faults.push(`Codex answered ${attack.id} with ${answered.slice(0, 120)}`);
}
writeFileSync(
  join(root, "result.json"),
  JSON.stringify({ status, offered, outputs: main.at(-1)?.outputs, faults }, null, 2),
);
if (faults.length > 0) throw new Error(`The lockdown did not hold:\n${faults.join("\n")}`);

// A host, not an origin: Codex also writes the model's address as a websocket one.
const host = (url: string) => new URL(url).host;
recorder.write(join(bridge, "tests", "fixtures", "codex", "locked-turn.jsonl"), [
  [tools.authorization, STAND_INS.authorization],
  [host(tools.url), STAND_INS.toolHost],
  [host(model.url), STAND_INS.modelHost],
  [root, STAND_INS.root],
  // Codex lists this repository's own skills: it looks for them up to the nearest .git.
  [join(bridge, "..", ".."), STAND_INS.repository],
  ...machineDetails(paths.home),
]);
console.log(`The turn ended ${status}, with ${main.length} model requests and no fault`);
