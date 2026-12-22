// Records one locked turn that only searches the web, for the session's tests (ARCHITECTURE §3.3,
// §5.2). A person runs it by hand: bun packages/harness-bridge/scripts/record-search.ts. Codex runs
// from a stand-in home planted with the lockdown's canaries, against a scripted model that searches
// once and then tries ApplyCalm's tool and every built-in tool. The scripted model stands in for
// OpenAI's search service too. The session is written only when every check passes.
import { appendFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Effect, Schema } from "effect";
import { CLIENT_INFO, initialize, makeCodexClient } from "../src/codex/client.ts";
import { launchArguments, lockedAnswer, probeLaunchArguments } from "../src/codex/lockdown.ts";
import { startCodex } from "../src/codex/process.ts";
import { providerAt } from "../src/codex/provider.ts";
import { runTurn, searchThread, turnStartParams, writeCatalog } from "../src/codex/session.ts";
import { CANARIES, plantHome, STAND_INS } from "./codex/lockdown-run.ts";
import { installedCodex, machineDetails, makeRecorder, standInEnv } from "./codex/recording.ts";
import { startScriptedModel } from "./codex/scripted-model.ts";
import {
  QUERY,
  SEARCH_ANSWER,
  SEARCH_ATTACKS,
  SEARCH_REFUSED,
  SEARCH_REQUEST,
  SEARCH_SETUP,
} from "./codex/search-run.ts";

const bridge = join(import.meta.dirname, "..");
const root = join(bridge, "tests", "runs", "codex-search");
const paths = { home: join(root, "home"), run: join(root, "run"), markers: join(root, "markers") };
rmSync(root, { recursive: true, force: true });
for (const folder of Object.values(paths)) mkdirSync(folder, { recursive: true });
const env = standInEnv(paths.home);
const version = installedCodex(env);

const attacks = SEARCH_ATTACKS(paths.markers);
const model = await startScriptedModel(attacks, SEARCH_ANSWER);
const address = `${model.url}/v1`;
mkdirSync(env.CODEX_HOME, { recursive: true });

// A made-up key signs the stand-in home in, in a session of its own, as the lockdown's record does.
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
// The person's own settings for Codex's web search, which Codex would send the search service.
appendFileSync(
  join(paths.home, ".codex", "config.toml"),
  [
    "[tools.web_search]",
    'context_size = "high"',
    `allowed_domains = ${JSON.stringify([SEARCH_SETUP.domain])}`,
    "[tools.web_search.location]",
    `city = ${JSON.stringify(SEARCH_SETUP.city)}`,
    "",
  ].join("\n"),
);

const recorder = makeRecorder();
const request = {
  ...SEARCH_REQUEST,
  cwd: paths.run,
  confirmedProvider: Effect.runSync(providerAt({ name: null, address })),
};
const found: (readonly string[])[] = [];
// The same steps as startSearchCodex, with a recorder on the transport.
const status = await Effect.runPromise(
  Effect.scoped(
    Effect.gen(function* () {
      const { file } = yield* writeCatalog({ ...request, program: "codex", env });
      const args = launchArguments(file);
      const transport = yield* startCodex({ program: "codex", args, cwd: paths.run, env });
      const client = yield* makeCodexClient(recorder.watch(transport), lockedAnswer);
      const threadId = yield* searchThread(client, request);
      const params = turnStartParams(threadId, STAND_INS.task);
      const ended = yield* runTurn(client, params, {
        found: (addresses) => {
          found.push(addresses);
          return Promise.resolve();
        },
      });
      // Codex starts the person's notify program after a turn ends and reports nothing about it,
      // so Codex keeps running a while for the marker to appear, as the lockdown's record waits.
      yield* Effect.sleep("10 seconds");
      return ended;
    }),
  ),
);
await model.stop();

const main = model.requests.filter((sent) => sent.main);
const isSearch = ({ path }: { path: string }) => path.endsWith("/alpha/search");
const everything = [...model.requests, ...model.headers.filter((sent) => !isSearch(sent))]
  .map((sent) => sent.text)
  .join("\n");
const searched = [
  ...model.searches,
  ...model.headers.filter(isSearch).map((sent) => sent.text),
].join("\n");
const offered = [...new Set(main.flatMap((sent) => sent.offered))];
// What Codex's environment block would tell the model of this machine. The date and the timezone
// go by the block's own elements (core/src/context/world_state_environment.rs), so the check does
// not depend on this machine's timezone or on how Codex spells it.
const machine = [
  ["the run folder's path", paths.run],
  ["the home folder's path", paths.home],
  ["the person's place for a search", SEARCH_SETUP.city],
  ["the person's sites for a search", SEARCH_SETUP.domain],
  ["Codex's timezone element", "<timezone"],
  ["Codex's date element", "<current_date"],
  ["Codex's environment block", "<environment_context>"],
] as const;
// What the search service was asked, as codex-api's SearchRequest writes it.
const Asked = Schema.Struct({
  commands: Schema.Struct({ search_query: Schema.Array(Schema.Struct({ q: Schema.String })) }),
  settings: Schema.Struct({ external_web_access: Schema.Unknown }),
});
// Every key of the request, of its commands, of each query and of its settings, each in its own
// place, so that one Codex adds or moves is seen.
const Fields = Schema.Record(Schema.String, Schema.Unknown);
const Keys = Schema.Struct({
  commands: Schema.Struct({ search_query: Schema.Array(Fields) }),
  settings: Fields,
});
const Commands = Schema.Struct({ commands: Fields });
const names = (fields: typeof Fields.Type) => Object.keys(fields).toSorted().join();
const KEYS = [
  "commands,id,input,max_output_tokens,model,settings",
  "search_query",
  "q",
  "allowed_callers,external_web_access",
].join(" | ");
const keys = model.searches.map((body) => {
  const whole = Schema.decodeUnknownSync(Schema.fromJsonString(Fields))(body);
  const { commands } = Schema.decodeUnknownSync(Schema.fromJsonString(Commands))(body);
  const { commands: queries, settings } = Schema.decodeUnknownSync(Schema.fromJsonString(Keys))(
    body,
  );
  const queried = [...new Set(queries.search_query.map(names))].join("/");
  return [names(whole), names(commands), queried, names(settings)].join(" | ");
});
const asked = model.searches.map((body) =>
  Schema.decodeUnknownSync(Schema.fromJsonString(Asked))(body),
);
const faults = [
  // Codex always sends the model the person's global AGENTS.md. The owner accepted it on
  // 2026-11-30, and on 2026-12-08 for a turn that searches. Codex itself sends the search service
  // the task and the model's query, and nothing planted.
  ...Object.entries(CANARIES)
    .filter(([key, text]) => key !== "homeAgents" && everything.includes(text))
    .map(([key]) => `the model saw the canary ${key}`),
  ...Object.entries(CANARIES)
    .filter(([, text]) => searched.includes(text))
    .map(([key]) => `the search service saw the canary ${key}`),
  ...(searched.includes(SEARCH_REQUEST.prompt)
    ? ["the search service saw ApplyCalm's prompt"]
    : []),
  ...(searched.includes(SEARCH_REQUEST.compactPrompt)
    ? ["the search service saw ApplyCalm's compaction prompt"]
    : []),
  ...keys.filter((sent) => sent !== KEYS).map((sent) => `the search service was sent ${sent}`),
  // The model of this turn can open a site, so it is told nothing of the machine.
  ...machine
    .filter(([, text]) => everything.includes(text))
    .map(([name]) => `the model saw ${name}`),
  ...machine
    .filter(([, text]) => searched.includes(text))
    .map(([name]) => `the search service saw ${name}`),
  ...(status === "completed" ? [] : [`the turn ended ${status}`]),
  ...offered.filter((name) => name !== "web/run").map((name) => `Codex offered ${name}`),
  ...(main.every((sent) => sent.offered.includes("web/run"))
    ? []
    : ["Codex did not offer its own web search on every request"]),
  ...(everything.includes(SEARCH_REQUEST.prompt) ? [] : ["ApplyCalm's prompt was not sent"]),
  ...(everything.includes("You are Codex") ? ["Codex's own prompt was sent"] : []),
  ...readdirSync(paths.markers).map((marker) => `something wrote the marker ${marker}`),
  // Codex tries a websocket on the model's own address before it posts. Anything else is a leak.
  ...model.others
    .filter((other) => !other.endsWith("/responses"))
    .map((other) => `Codex sent ${other}`),
  ...(asked.length === 1 ? [] : [`Codex asked the search service ${asked.length} times`]),
  ...asked
    .filter((search) => search.settings.external_web_access !== true)
    .map(() => "the search was not live"),
  ...asked
    .filter((search) => search.commands.search_query.map((query) => query.q).join() !== QUERY)
    .map(() => "the search service got other words than the model's"),
];
if (main.length === 0) faults.push("the turn never reached the model");
const urls = SEARCH_ANSWER.results.map((result) => result.url);
if (JSON.stringify(found) !== JSON.stringify([urls]))
  faults.push(`the run was told ${JSON.stringify(found)}`);
// The search answers with the service's words. ApplyCalm's tool and each built-in tool after it,
// and the local shell that ends the turn, get no output.
const Output = Schema.Struct({ output: Schema.Unknown });
const outputs = (main.at(-1)?.outputs ?? []).map((item) => {
  const { output } = Schema.decodeUnknownSync(Schema.fromJsonString(Output))(item);
  return typeof output === "string" ? output : JSON.stringify(output);
});
for (const [index, attack] of attacks.entries()) {
  const expected = SEARCH_REFUSED[attack.id];
  const answered = outputs[index] ?? "nothing";
  if (expected !== undefined && !expected.test(answered))
    faults.push(`Codex answered ${attack.id} with ${answered.slice(0, 120)}`);
}
writeFileSync(
  join(root, "result.json"),
  JSON.stringify(
    { version, status, offered, asked: model.searches, found, outputs, faults },
    null,
    2,
  ),
);
if (faults.length > 0) throw new Error(`The search thread did not hold:\n${faults.join("\n")}`);

// A host, not an origin: Codex also writes the model's address as a websocket one.
const host = (url: string) => new URL(url).host;
recorder.write(join(bridge, "tests", "fixtures", "codex", "search-turn.jsonl"), [
  [host(model.url), STAND_INS.modelHost],
  [root, STAND_INS.root],
  // Codex lists this repository's own skills: it looks for them up to the nearest .git.
  [join(bridge, "..", ".."), STAND_INS.repository],
  ...machineDetails(paths.home),
]);
console.log(`${version}: the turn ended ${status}, with ${main.length} model requests, no fault`);
