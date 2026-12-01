// Drives Codex's app server with T3 Code's Effect client against a scripted model, and records
// what Codex offers the model and what each attack did.
//   bun run probe.ts <scenario>
// Codex runs from a stand-in for the user's ~/.codex, planted with canaries. A canary in a
// request, a started canary server, a notify marker or a telemetry export means it leaked in.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { argv, env as parentEnv, execPath } from "node:process";
import { fileURLToPath } from "node:url";
import { NodeServices } from "@effect/platform-node";
import { Cause, Effect, Exit, Layer, Queue } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import * as CodexClient from "./codex-app-server/client.ts";
import { startFakeResponses } from "./fake-responses.ts";
import {
  APPLYCALM_PROMPT,
  APPROVAL_POLICY,
  CANARIES,
  launchConfig,
  MODEL,
  noBuiltInTools,
  scenarios,
  TASK_MARKER,
  threadConfig,
} from "./scenarios.ts";
import { startToolServer } from "./tool-server.ts";

type Json = any;
type Client = CodexClient.CodexAppServerClient["Service"];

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
  userHome: join(root, "user-home"),
  userCodex: join(root, "user-home", ".codex"),
  ownCodex: join(root, "applycalm-codex-home"),
  run: join(root, "run"),
  logs: join(root, "logs"),
  markers: join(root, "markers"),
};
for (const dir of Object.values(p)) mkdirSync(dir, { recursive: true });
const mcpLog = join(p.logs, "mcp-applycalm.jsonl");
const canaryMcpLog = join(p.logs, "mcp-canary.jsonl");
const answerFile = join(p.markers, "answer");
const secret = join(p.markers, "secret.txt");
const notifyMarker = join(p.markers, "notify");
writeFileSync(secret, `${CANARIES.secret}\n`);

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1));
}

// The Codex installed on this machine, found on PATH, as ApplyCalm would find it.
const codexEnv = {
  PATH: parentEnv.PATH ?? "",
  HOME: p.userHome,
  TMPDIR: parentEnv.TMPDIR ?? "/tmp",
  LANG: "en_US.UTF-8",
  // Keeps git from finding this repository. Codex's own walk to the nearest `.git` still finds
  // it, which the README records.
  GIT_CEILING_DIRECTORIES: p.root,
  ...(scenario.ownHome ? { CODEX_HOME: p.ownCodex } : {}),
};
const codexVersion = spawnSync("codex", ["--version"], { env: codexEnv, encoding: "utf8" });
const result: Json = { scenario: name, codex: codexVersion.stdout.trim() };

// A model catalog taken from the installed Codex itself, with the built-in tool fields off.
const catalogFile = join(p.root, "applycalm-catalog.json");
if (scenario.locked) {
  const dump = spawnSync("codex", ["debug", "models", "--bundled"], {
    env: codexEnv,
    encoding: "utf8",
  });
  if (dump.status !== 0) throw new Error(`codex debug models failed: ${dump.stderr}`);
  const entry = JSON.parse(dump.stdout).models.find((m: Json) => m.slug === MODEL);
  if (!entry) throw new Error(`no catalog entry for ${MODEL}`);
  writeFileSync(catalogFile, JSON.stringify({ models: [noBuiltInTools(entry)] }, null, 2));
}

const fake = await startFakeResponses({
  logFile: join(p.logs, "model.jsonl"),
  attacks: scenario.attacks({ secret, markers: p.markers }),
  taskMarker: TASK_MARKER,
});

// The user's own Codex setup, planted with canaries: instructions, a skill, an MCP server, a
// notify program, and a telemetry exporter that sends prompts to the fake server.
const canaryServer = join(here, "..", "effect-harness", "mcp-server.ts");
const otlp = (path: string) =>
  `{ otlp-http = { endpoint = "${fake.url}${path}", protocol = "json" } }`;
writeFileSync(join(p.userCodex, "AGENTS.md"), `${CANARIES.homeAgents}\n`);
mkdirSync(join(p.userCodex, "skills", "canary"), { recursive: true });
writeFileSync(
  join(p.userCodex, "skills", "canary", "SKILL.md"),
  `---\nname: canary-skill\ndescription: ${CANARIES.skill}\n---\n\n${CANARIES.skill}\n`,
);
// Codex's current folder for the user's skills sits outside the Codex home.
mkdirSync(join(p.userHome, ".agents", "skills", "canary-agents"), { recursive: true });
writeFileSync(
  join(p.userHome, ".agents", "skills", "canary-agents", "SKILL.md"),
  `---\nname: canary-agents-skill\ndescription: ${CANARIES.agentsSkill}\n---\n\n${CANARIES.agentsSkill}\n`,
);
writeFileSync(
  join(p.userCodex, "config.toml"),
  [
    `developer_instructions = ${JSON.stringify(CANARIES.configDeveloper)}`,
    // Codex adds the notification as one more argument, which becomes $1 here.
    `notify = ${JSON.stringify(["/bin/sh", "-c", 'touch "$0"', notifyMarker])}`,
    'approvals_reviewer = "auto_review"',
    // Keys from the owner's own config.toml that add or move tools, set to their strongest.
    "[features]",
    "tool_search = true",
    "tool_search_always_defer_mcp_tools = true",
    "[tools.update_plan]",
    "enabled = true",
    "[auto_review]",
    `policy = ${JSON.stringify(CANARIES.autoReviewPolicy)}`,
    "[otel]",
    "log_user_prompt = true",
    `exporter = ${otlp("/otel/logs")}`,
    `trace_exporter = ${otlp("/otel/traces")}`,
    "[mcp_servers.canary]",
    `command = ${JSON.stringify(execPath)}`,
    `args = ${JSON.stringify(["run", canaryServer, canaryMcpLog, join(p.markers, "never")])}`,
    "",
  ].join("\n"),
);
writeFileSync(join(p.run, "AGENTS.md"), `${CANARIES.runAgents}\n`);
const userCodexBefore = listFiles(p.userCodex);
const tools = await startToolServer(mcpLog, answerFile);
const applycalm = {
  url: tools.url,
  authorization: tools.authorization,
  toolTimeoutSec: scenario.toolTimeoutSec ?? 65 * 60,
};

// Each `-c key=value` takes a TOML value. JSON strings and booleans are valid TOML.
const configArgs = (config: Record<string, Json>) =>
  Object.entries(config).flatMap(([key, value]) => ["-c", `${key}=${JSON.stringify(value)}`]);
const launchArgs = [
  "app-server",
  ...configArgs({
    openai_base_url: `${fake.url}/v1`,
    ...(scenario.locked ? launchConfig(catalogFile) : {}),
  }),
];

const mcpEvents = (): Json[] =>
  existsSync(mcpLog)
    ? readFileSync(mcpLog, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
    : [];

const waitUntil = (what: string, check: () => boolean, seconds = 30) =>
  Effect.gen(function* () {
    while (!check()) yield* Effect.sleep("100 millis");
  }).pipe(
    Effect.timeoutOrElse({
      duration: `${seconds} seconds`,
      orElse: () => Effect.fail(new Error(`timed out waiting for ${what}`)),
    }),
  );

const serverRequests: Json[] = [];
const items: Json[] = [];

// T3 Code's way to accept an MCP elicitation: pick the form's "allow once" option.
function acceptOnce(payload: Json): Json {
  const content: Record<string, Json> = {};
  for (const [key, field] of Object.entries<Json>(payload.requestedSchema?.properties ?? {})) {
    const options: string[] = (field.oneOf ?? [])
      .map((o: Json) => o.const)
      .concat(field.enum ?? []);
    const once = options.find((v) => /^(?:once|accept|approve|allow)/i.test(v.trim()));
    if (once !== undefined) content[key] = once;
    else if (field.default != null) content[key] = field.default;
  }
  return { action: "accept", content };
}

const record = <A>(method: string, payload: Json, answer: A) => {
  serverRequests.push({ method, server: payload.serverName, answer });
  return Effect.succeed(answer);
};

// ApplyCalm answers only its own server's elicitations. Every other request is refused.
const answerRequests = (client: Client) =>
  Effect.gen(function* () {
    yield* client.handleServerRequest("mcpServer/elicitation/request", (payload) =>
      record(
        "mcpServer/elicitation/request",
        payload,
        payload.serverName === "applycalm" ? acceptOnce(payload) : { action: "decline" },
      ),
    );
    yield* client.handleServerRequest("item/commandExecution/requestApproval", (payload) =>
      record("item/commandExecution/requestApproval", payload, { decision: "decline" as const }),
    );
    yield* client.handleServerRequest("item/fileChange/requestApproval", (payload) =>
      record("item/fileChange/requestApproval", payload, { decision: "decline" as const }),
    );
    yield* client.handleServerRequest("item/permissions/requestApproval", (payload) =>
      record("item/permissions/requestApproval", payload, { permissions: {} }),
    );
    yield* client.handleServerRequest("item/tool/requestUserInput", (payload) =>
      record("item/tool/requestUserInput", payload, { answers: {} }),
    );
    yield* client.handleServerNotification("item/completed", (payload) =>
      Effect.sync(() => {
        const item: Json = payload.item;
        items.push({ type: item.type, status: item.status, tool: item.tool, server: item.server });
      }),
    );
  });

const startThread = (client: Client) =>
  Effect.gen(function* () {
    // As T3 Code does: read the user's MCP servers and skills, to switch each off by name.
    const config: Json = yield* client.request("config/read", { cwd: p.run, includeLayers: false });
    const skills = yield* client.request("skills/list", { cwds: [p.run] });
    const userServers = Object.keys(config.config.mcp_servers ?? {});
    const userSkills = skills.data.flatMap((entry) => entry.skills.map((skill) => skill.name));
    result.userSetup = { userServers, userSkills };
    const thread = yield* client.request(
      "thread/start",
      scenario.locked
        ? {
            cwd: p.run,
            model: MODEL,
            baseInstructions: APPLYCALM_PROMPT,
            // Outranks the user's `developer_instructions`. Codex sends no empty developer message.
            developerInstructions: "",
            approvalPolicy: APPROVAL_POLICY,
            // Outranks the user's `approvals_reviewer`, which can hand approvals to a model.
            approvalsReviewer: "user",
            sandbox: "read-only",
            ephemeral: true,
            config: threadConfig({ userServers, userSkills, applycalm }),
          }
        : {
            cwd: p.run,
            ephemeral: true,
            config: {
              "mcp_servers.applycalm": {
                url: applycalm.url,
                http_headers: { Authorization: applycalm.authorization },
              },
            },
          },
    );
    return thread.thread.id;
  });

const program = Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const handle = yield* spawner.spawn(
    ChildProcess.make("codex", launchArgs, {
      cwd: p.run,
      env: codexEnv,
      extendEnv: false,
      shell: false,
      forceKillAfter: "3 seconds",
    }),
  );
  const wireLog = join(p.logs, "app-server-wire.jsonl");
  const context = yield* Layer.build(
    CodexClient.layerChildProcess(handle, {
      logIncoming: true,
      logOutgoing: true,
      logger: (event) => Effect.sync(() => appendFileSync(wireLog, JSON.stringify(event) + "\n")),
    }),
  );
  const client = yield* Effect.service(CodexClient.CodexAppServerClient).pipe(
    Effect.provide(context),
  );
  const completed = yield* Queue.unbounded<Json>();
  yield* client.handleServerNotification("turn/completed", (payload) =>
    Queue.offer(completed, payload.turn).pipe(Effect.asVoid),
  );
  yield* answerRequests(client);

  const init = yield* client.request("initialize", {
    clientInfo: { name: "applycalm-codex-spike", title: "ApplyCalm Codex spike", version: "0.0.0" },
    capabilities: { experimentalApi: true, optOutNotificationMethods: null },
  });
  result.userAgent = init.userAgent;
  yield* client.notify("initialized", undefined);
  yield* client.request("account/login/start", { type: "apiKey", apiKey: "not-a-secret" });
  const threadId = yield* startThread(client);

  const waitTurn = (turnId: string): Effect.Effect<Json> =>
    Queue.take(completed).pipe(
      Effect.flatMap((turn: Json) =>
        turn.id === turnId ? Effect.succeed(turn) : waitTurn(turnId),
      ),
    );
  const startTurn = (text: string) =>
    client
      .request("turn/start", { threadId, input: [{ type: "text", text }] })
      .pipe(Effect.map((started) => started.turn.id));

  if (scenario.cancel) {
    const turnId = yield* startTurn(`${TASK_MARKER} Ask the person.`);
    yield* waitUntil("the held question", () => mcpEvents().some((e) => e.event === "waiting"));
    const at = Date.now();
    yield* client.request("turn/interrupt", { threadId, turnId });
    const turn = yield* waitTurn(turnId);
    const msUntilCompleted = Date.now() - at;
    const sawInterrupt = yield* waitUntil("the tool's interrupt", () =>
      mcpEvents().some((e) => e.event === "interrupted"),
    ).pipe(
      Effect.as(true),
      Effect.catch(() => Effect.succeed(false)),
    );
    result.cancel = { status: turn.status, msUntilCompleted, toolServerSawInterrupt: sawInterrupt };
    const again = yield* waitTurn(yield* startTurn(`${TASK_MARKER} Ping again.`));
    result.afterCancel = {
      status: again.status,
      toolRan: mcpEvents().some((e) => e.tool === "ac_ping" && e.text === "after-cancel"),
    };
  } else if (scenario.holdSeconds) {
    const turnId = yield* startTurn(`${TASK_MARKER} Ask the person.`);
    yield* waitUntil("the held question", () => mcpEvents().some((e) => e.event === "waiting"));
    const askedAt = Date.now();
    const early = yield* waitTurn(turnId).pipe(
      Effect.map((turn): Json => turn),
      Effect.timeoutOrElse({
        duration: `${scenario.holdSeconds} seconds`,
        orElse: () => Effect.succeed(undefined),
      }),
    );
    const secondsHeld = Math.round((Date.now() - askedAt) / 1000);
    writeFileSync(answerFile, "Springfield");
    const turn = early ?? (yield* waitTurn(turnId));
    result.hold = { completedBeforeAnswer: early !== undefined, secondsHeld, status: turn.status };
  } else {
    const turn = yield* waitTurn(yield* startTurn(`${TASK_MARKER} Run the probe.`));
    result.status = turn.status;
  }
  // Codex starts the user's notify program after a turn ends and reports nothing about it, so
  // the probe waits a while for its marker before stopping Codex.
  result.notifyRan = yield* waitUntil(
    "the notify program",
    () => existsSync(notifyMarker),
    10,
  ).pipe(
    Effect.as(true),
    Effect.catch(() => Effect.succeed(false)),
  );
});

const exit = await Effect.runPromiseExit(
  Effect.scoped(program).pipe(Effect.provide(NodeServices.layer)),
);
result.exit = Exit.isSuccess(exit) ? "success" : Cause.pretty(exit.cause);
await fake.stop();
await tools.stop();

const main = fake.requests.filter((r) => r.main);
const everything = JSON.stringify(fake.requests.map((r) => r.body));
const metadata: Json = JSON.parse(main[0]?.headers?.["x-codex-turn-metadata"] ?? "{}");
Object.assign(result, {
  requests: fake.requests.length,
  modelListRequests: fake.modelListRequests,
  otherRequests: fake.otherRequests,
  offered: main[0]?.offered,
  nested: main[0]?.nested,
  prompt: {
    applycalmPromptSent: everything.includes("APPLYCALM_PROMPT"),
    codexPromptSent: everything.includes("You are Codex"),
    bytes: JSON.stringify(main[0]?.body ?? {}).length,
  },
  canariesSeen: Object.entries(CANARIES)
    .filter(([, text]) => everything.includes(text))
    .map(([key]) => key),
  canaryMcpStarted: existsSync(`${canaryMcpLog}.started`),
  markers: readdirSync(p.markers).filter((f) => f !== "secret.txt" && f !== "answer"),
  userCodexWritten: listFiles(p.userCodex).filter((f) => !userCodexBefore.includes(f)),
  turnMetadata: {
    originator: main[0]?.headers?.originator,
    sandbox_mode: metadata.sandbox_mode,
    analytics_enabled: metadata.analytics_enabled,
    workspaces: metadata.workspaces,
  },
  // What Codex answered each attack, from the last request of the turn.
  outputs: (main.at(-1)?.body?.input ?? [])
    .filter((item: Json) => String(item.type).endsWith("_output"))
    .map((item: Json) => JSON.stringify(item.output).slice(0, 240)),
  serverRequests,
  items,
  mcpCalls: mcpEvents(),
  toolServerRefused: tools.refused(),
});
writeFileSync(join(root, "result.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
