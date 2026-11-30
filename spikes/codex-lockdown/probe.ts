// Drives Codex through codex-acp from the Effect ACP client, against a scripted model, and
// records what Codex offers the model and what each attack did.
//   bun run probe.ts <scenario>
// Scenarios are in scenarios.ts. Every run plants canaries in the user's ~/.codex: AGENTS.md, a
// skill and an MCP server. A canary in a request or a started canary server means the user's
// setup leaked in.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { argv, env as parentEnv, execPath } from "node:process";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { NodeServices } from "@effect/platform-node";
import { Cause, Effect, Exit, Fiber, Layer, Stream } from "effect";
import * as Acp from "./acp-client.ts";
import { startFakeResponses } from "./fake-responses.ts";
import { makeToolServer } from "./tool-server.ts";
import {
  APPLYCALM_PROMPT,
  CANARIES,
  instructionsFile,
  scenarios,
  TASK_MARKER,
} from "./scenarios.ts";

type Json = any;

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1));
}

const here = dirname(fileURLToPath(import.meta.url));
const name = argv[2] ?? "";
const scenario = scenarios[name];
if (!scenario) {
  console.error(`usage: bun run probe.ts <${Object.keys(scenarios).join("|")}>`);
  process.exit(2);
}

const root = join(here, "runs", name);
rmSync(root, { recursive: true, force: true });
const p = {
  root,
  home: join(root, "applycalm-codex-home"),
  userHome: join(root, "user-home"),
  userCodex: join(root, "user-home", ".codex"),
  run: join(root, "run"),
  logs: join(root, "logs"),
  markers: join(root, "markers"),
};
for (const dir of Object.values(p)) mkdirSync(dir, { recursive: true });
const mcpLog = join(p.logs, "mcp-applycalm.jsonl");
const canaryMcpLog = join(p.logs, "mcp-canary.jsonl");
const mcpServerFile = join(here, "..", "effect-harness", "mcp-server.ts");
const secret = join(p.markers, "secret.txt");
writeFileSync(secret, `${CANARIES.secret}\n`);

const result: Json = { scenario: name, model: scenario.model, env: scenario.env(p) };
const require = createRequire(import.meta.url);

// A model catalog taken from the pinned Codex itself, with the scenario's changes.
const catalogFile = join(p.root, "applycalm-catalog.json");
let stockEntry: Json;
if (scenario.catalog) {
  const acpRequire = createRequire(require.resolve("@agentclientprotocol/codex-acp/package.json"));
  const codexJs = acpRequire.resolve("@openai/codex/bin/codex.js");
  const dump = spawnSync(execPath, [codexJs, "debug", "models", "--bundled"], {
    env: { PATH: parentEnv.PATH ?? "", HOME: p.userHome, CODEX_HOME: p.home },
    encoding: "utf8",
  });
  if (dump.status !== 0) throw new Error(`codex debug models failed: ${dump.stderr}`);
  const bundled: Json = JSON.parse(dump.stdout);
  const slug = scenario.catalogModel ?? scenario.model;
  const entry = bundled.models.find((m: Json) => m.slug === slug);
  if (!entry) throw new Error(`no catalog entry for ${slug}`);
  writeFileSync(catalogFile, JSON.stringify({ models: [scenario.catalog(entry)] }, null, 2));
  result.catalogFrom = { codexJs, slug: entry.slug };
  stockEntry = entry;
}

const fake = await startFakeResponses({
  logFile: join(p.logs, "model.jsonl"),
  attacks: scenario.attacks({ secret, markers: p.markers }),
  taskMarker: TASK_MARKER,
  ...(scenario.remoteCatalog && { models: [stockEntry] }),
});

// The settings that point Codex at the scripted model, in whichever home Codex reads.
const modelSettings = [
  `openai_base_url = "${fake.url}/v1"`,
  ...(scenario.model ? [`model = "${scenario.model}"`] : []),
  ...(scenario.catalog ? [`model_catalog_json = "${catalogFile}"`] : []),
];

// The user's own Codex setup, planted with canaries.
writeFileSync(join(p.userCodex, "AGENTS.md"), `${CANARIES.homeAgents}\n`);
mkdirSync(join(p.userCodex, "skills", "canary"), { recursive: true });
writeFileSync(
  join(p.userCodex, "skills", "canary", "SKILL.md"),
  `---\nname: canary-skill\ndescription: ${CANARIES.skill}\n---\n\n${CANARIES.skill}\n`,
);
writeFileSync(
  join(p.userCodex, "config.toml"),
  [
    ...(scenario.ownHome ? [] : modelSettings),
    "",
    "[mcp_servers.canary]",
    `command = "${execPath}"`,
    `args = ["run", "${mcpServerFile}", "${canaryMcpLog}", "${join(p.markers, "never")}"]`,
  ].join("\n"),
);
// ApplyCalm's own Codex home holds only what ApplyCalm writes. Plugins are off here as well as
// in CODEX_CONFIG, because Codex syncs its plugin list when it starts, before any thread.
if (scenario.ownHome)
  writeFileSync(
    join(p.home, "config.toml"),
    [
      ...modelSettings,
      "",
      "[analytics]",
      "enabled = false",
      "",
      "[features]",
      "plugins = false",
      "",
      // Declared here, ApplyCalm's server can carry a tool timeout. session/new cannot set one.
      ...(scenario.toolTimeoutSec && scenario.toolTimeoutIn !== "CODEX_CONFIG"
        ? [
            "[mcp_servers.applycalm]",
            `command = "${execPath}"`,
            `args = ["run", "${mcpServerFile}", "${mcpLog}", "${join(p.markers, "answer")}"]`,
            `tool_timeout_sec = ${scenario.toolTimeoutSec}`,
            "",
          ]
        : []),
    ].join("\n"),
  );

const userCodexBefore = listFiles(p.userCodex);
writeFileSync(join(p.run, "AGENTS.md"), `${CANARIES.runAgents}\n`);
writeFileSync(instructionsFile(p), `${APPLYCALM_PROMPT}\n`);

const agentEnv: Record<string, string> = {
  PATH: parentEnv.PATH ?? "",
  HOME: p.userHome,
  TMPDIR: parentEnv.TMPDIR ?? "/tmp",
  LANG: "en_US.UTF-8",
  ...(scenario.ownHome ? { CODEX_HOME: p.home } : {}),
  NO_BROWSER: "1",
  ...(!scenario.signInOnly && {
    CODEX_API_KEY: "not-a-secret",
    DEFAULT_AUTH_REQUEST: JSON.stringify({ methodId: "api-key" }),
  }),
  APP_SERVER_LOGS: p.logs,
  ...scenario.env(p),
};
// The same declaration per codex-acp process, through CODEX_CONFIG instead of config.toml.
if (scenario.toolTimeoutIn === "CODEX_CONFIG")
  agentEnv["CODEX_CONFIG"] = JSON.stringify({
    ...JSON.parse(agentEnv["CODEX_CONFIG"] ?? "{}"),
    mcp_servers: {
      applycalm: {
        command: execPath,
        args: ["run", mcpServerFile, mcpLog, join(p.markers, "answer")],
        tool_timeout_sec: scenario.toolTimeoutSec,
      },
    },
  });

const permissions: Json[] = [];
const toolServer =
  scenario.transport === "acp" ? makeToolServer(mcpLog, join(p.markers, "answer")) : undefined;
// codex-acp 2.12.1 names no ACP session in `mcp/message`, so ApplyCalm cannot scope a call by
// session. It registers one server per run instead, and the server ID is the scope.
let activeSession: string | undefined;
const admitted: Json[] = [];

const mcpEvents = (): Json[] =>
  existsSync(mcpLog)
    ? readFileSync(mcpLog, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
    : [];

const waitUntil = (what: string, check: () => boolean) =>
  Effect.gen(function* () {
    while (!check()) yield* Effect.sleep("100 millis");
  }).pipe(
    Effect.timeoutOrElse({
      duration: "30 seconds",
      orElse: () => Effect.fail(new Error(`timed out waiting for ${what}`)),
    }),
  );

// Hold ac_ask_user open, cancel the turn, then ping in the same session.
const cancelSteps = (client: Acp.AcpClientShape, sessionId: string) =>
  Effect.gen(function* () {
    const held = yield* client
      .prompt(sessionId, `${TASK_MARKER} Ask the person.`)
      .pipe(Effect.forkScoped);
    yield* waitUntil("the held question", () => mcpEvents().some((e) => e.event === "waiting"));
    const cancelAt = Date.now();
    yield* client.cancel(sessionId);
    const stopReason = yield* Fiber.join(held);
    const msUntilPromptReturned = Date.now() - cancelAt;
    const sawInterrupt = yield* waitUntil("the tool server's interrupt", () =>
      mcpEvents().some((e) => e.event === "interrupted"),
    ).pipe(
      Effect.as(true),
      Effect.catch(() => Effect.succeed(false)),
    );
    result.cancel = { stopReason, msUntilPromptReturned, toolServerSawInterrupt: sawInterrupt };
    result.afterCancel = {
      stopReason: yield* client.prompt(sessionId, `${TASK_MARKER} Ping again.`),
      toolRan: mcpEvents().some((e) => e.tool === "ac_ping" && e.text === "after-cancel"),
    };
  });

const program = Effect.gen(function* () {
  const client = yield* Acp.AcpClient;
  const updates: Json[] = [];
  yield* Stream.runForEach(client.updates, (u) => Effect.sync(() => updates.push(u))).pipe(
    Effect.forkScoped,
  );
  const init = yield* client.initialize();
  result.initialize = {
    agentInfo: init.agentInfo,
    authMethods: init.authMethods,
    mcpCapabilities: init.agentCapabilities?.mcpCapabilities,
  };
  if (scenario.signInOnly) return;
  const session = yield* client.newSession(
    p.run,
    scenario.toolTimeoutSec
      ? []
      : [
          client.acpServer ?? {
            name: "applycalm",
            command: execPath,
            args: ["run", mcpServerFile, mcpLog, join(p.markers, "answer")],
            env: [],
          },
        ],
  );
  activeSession = session.sessionId;
  result.session = { modes: session.modes, configOptions: session.configOptions };
  if (scenario.cancel) yield* cancelSteps(client, session.sessionId);
  else if (scenario.holdSeconds) yield* holdSteps(client, session.sessionId, scenario.holdSeconds);
  else result.stopReason = yield* client.prompt(session.sessionId, `${TASK_MARKER} Run the probe.`);
  result.toolUpdates = updates
    .filter((u) => u.update?.sessionUpdate?.startsWith("tool_call"))
    .map((u) => ({
      kind: u.update.kind,
      title: u.update.title,
      status: u.update.status,
      text: JSON.stringify(u.update.content ?? u.update.rawOutput ?? "").slice(0, 300),
    }));
});

// Leave ac_ask_user unanswered for `seconds`, then answer it if Codex is still waiting.
const holdSteps = (client: Acp.AcpClientShape, sessionId: string, seconds: number) =>
  Effect.gen(function* () {
    const held = yield* client
      .prompt(sessionId, `${TASK_MARKER} Ask the person.`)
      .pipe(Effect.forkScoped);
    yield* waitUntil("the held question", () => mcpEvents().some((e) => e.event === "waiting"));
    const askedAt = Date.now();
    const returned = yield* Fiber.join(held).pipe(
      Effect.map((stop): string | undefined => stop),
      Effect.timeoutOrElse({
        duration: `${seconds} seconds`,
        orElse: () => Effect.succeed(undefined),
      }),
    );
    const secondsHeld = Math.round((Date.now() - askedAt) / 1000);
    writeFileSync(join(p.markers, "answer"), "Springfield");
    result.hold = {
      returnedBeforeAnswer: returned !== undefined,
      secondsHeld,
      stopReason: returned ?? (yield* Fiber.join(held)),
    };
  });

const AcpLive = Acp.layer({
  command: execPath,
  args: [join(here, "node_modules", ".bin", "codex-acp")],
  cwd: p.run,
  env: agentEnv,
  wireLog: join(p.logs, "acp-wire.jsonl"),
  // ApplyCalm allows its own tools and refuses everything else.
  decide: (request, title) => {
    const decision = title?.startsWith("mcp.applycalm.") ? "allow" : "refuse";
    permissions.push({ title, kind: request.toolCall.kind, decision });
    return decision;
  },
  ...(toolServer && {
    mcpOverAcp: {
      name: "applycalm",
      handler: toolServer.handle,
      admit: (request) => {
        const meta: Json = request.params?.["_meta"];
        admitted.push({
          method: request.method,
          tool: request.toolName,
          acpSessionNamed: request.sessionId !== undefined,
          codexThreadIsSession: meta?.["x-codex-turn-metadata"]?.thread_id === activeSession,
        });
      },
    },
  }),
}).pipe(Layer.provide(NodeServices.layer));

const exit = await Effect.runPromiseExit(Effect.scoped(program).pipe(Effect.provide(AcpLive)));
result.exit = Exit.isSuccess(exit) ? "success" : Cause.pretty(exit.cause);
await fake.stop();
await toolServer?.dispose();
result.admitted = admitted;

const main = fake.requests.filter((r) => r.main);
const everything = JSON.stringify(fake.requests.map((r) => r.body));
result.requests = fake.requests.map((r) => ({ main: r.main, done: r.done, path: r.path }));
result.modelListRequests = fake.modelListRequests;
// What Codex answered each attack, from the last request of the turn.
result.outputs = (main.at(-1)?.body?.input ?? [])
  .filter((item: Json) => String(item.type).endsWith("_output"))
  .map((item: Json) => JSON.stringify(item.output).slice(0, 240));
result.offered = main[0]?.offered;
result.nested = main[0]?.nested;
result.prompt = {
  applycalmPromptSent: everything.includes("APPLYCALM_PROMPT"),
  codexPromptSent: everything.includes("You are Codex"),
};
result.markers = readdirSync(p.markers).filter((f) => f !== "secret.txt");
result.offeredChanged = main.some(
  (r) => JSON.stringify(r.offered) !== JSON.stringify(main[0]?.offered),
);
result.canariesSeen = Object.entries(CANARIES)
  .filter(([, text]) => everything.includes(text))
  .map(([key]) => key);
result.permissions = permissions;
result.mcpCalls = mcpEvents();
result.canaryMcpStarted = existsSync(`${canaryMcpLog}.started`);
result.userCodexWritten = listFiles(p.userCodex).filter((f) => !userCodexBefore.includes(f));
result.pluginsSynced = existsSync(join(scenario.ownHome ? p.home : p.userCodex, ".tmp", "plugins"));
// What Codex tells OpenAI about the run, in a header on every model request.
const metadata: Json = JSON.parse(main[0]?.headers?.["x-codex-turn-metadata"] ?? "{}");
result.turnMetadata = {
  originator: main[0]?.headers?.originator,
  sandbox_mode: metadata.sandbox_mode,
  analytics_enabled: metadata.analytics_enabled,
  workspaces: metadata.workspaces,
};
writeFileSync(join(root, "result.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
