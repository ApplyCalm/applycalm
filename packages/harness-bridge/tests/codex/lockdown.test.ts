import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Option, Schema } from "effect";
import { Declined } from "../../src/codex/client.ts";
import {
  type ConfigAnswer,
  launchArguments,
  lockedAnswer,
  lockedCatalog,
  lockedThreadStart,
  ModelNotInCatalog,
  probeLaunchArguments,
  readUserSetup,
  checkServers,
  searchThreadStart,
  ServerNameTaken,
} from "../../src/codex/lockdown.ts";
import { readSession } from "./replay.ts";

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect);
const failure = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.flip(effect));

// Codex reads these only at launch, so the recorded session cannot show them.
void test("Codex starts with the catalog file, plugins and analytics off, and no telemetry", () => {
  const args = launchArguments("/run/catalog.json");
  assert.equal(args[0], "app-server");
  const settings = args.filter((_, index) => args[index - 1] === "-c");
  assert.deepEqual(settings, [
    'model_catalog_json="/run/catalog.json"',
    "features.plugins=false",
    "features.code_mode_host=false",
    "features.multi_env_copy_file=false",
    "features.statsig_gates=false",
    "analytics.enabled=false",
    'otel.exporter="none"',
    'otel.trace_exporter="none"',
    'otel.metrics_exporter="none"',
  ]);
});

void test("the probe starts with plugins, analytics and telemetry off, without hiding models", () => {
  const args = probeLaunchArguments();
  assert.equal(args[0], "app-server");
  const settings = args.filter((_, index) => args[index - 1] === "-c");
  assert.deepEqual(settings, [
    "features.plugins=false",
    "features.code_mode_host=false",
    "features.multi_env_copy_file=false",
    "features.statsig_gates=false",
    "analytics.enabled=false",
    'otel.exporter="none"',
    'otel.trace_exporter="none"',
    'otel.metrics_exporter="none"',
  ]);
  assert.equal(
    settings.some((entry) => entry.startsWith("model_catalog_json=")),
    false,
  );
});

void test("the catalog keeps the model's entry with every field that adds a built-in tool off", async () => {
  const bundled = {
    models: [
      { slug: "made-up-model", shell_type: "local", supports_search_tool: true, context: 9 },
      { slug: "other-model", shell_type: "local" },
    ],
  };
  const catalog = await run(lockedCatalog(bundled, "made-up-model"));
  assert.deepEqual(catalog.models, [
    {
      slug: "made-up-model",
      context: 9,
      shell_type: "disabled",
      apply_patch_tool_type: null,
      tool_mode: null,
      multi_agent_version: null,
      experimental_supported_tools: [],
      supports_search_tool: false,
    },
  ]);
  const missing = await failure(lockedCatalog(bundled, "absent-model"));
  assert.ok(missing instanceof ModelNotInCatalog);
});

void test("ApplyCalm refuses an elicitation from any server but its own", async () => {
  const params = {
    serverName: "made-up-server",
    mode: "form",
    requestedSchema: { properties: {} },
  };
  const answer = await run(lockedAnswer("mcpServer/elicitation/request", params));
  assert.deepEqual(answer, { action: "decline", content: null, _meta: null });
});

void test("ApplyCalm allows its own server's call once, by the form's own option", async () => {
  const once = { type: "string", oneOf: [{ const: "always" }, { const: "Allow once" }] };
  const params = {
    serverName: "applycalm",
    mode: "form",
    requestedSchema: { properties: { once } },
  };
  const answer = await run(lockedAnswer("mcpServer/elicitation/request", params));
  assert.deepEqual(answer, { action: "accept", content: { once: "Allow once" }, _meta: null });
});

void test("ApplyCalm declines a command, a file change and permissions, and refuses the unknown", async () => {
  const decline = { decision: "decline" };
  assert.deepEqual(await run(lockedAnswer("item/commandExecution/requestApproval", {})), decline);
  assert.deepEqual(await run(lockedAnswer("item/fileChange/requestApproval", {})), decline);
  const permissions = await run(lockedAnswer("item/permissions/requestApproval", {}));
  assert.deepEqual(permissions, { permissions: {} });
  assert.ok((await failure(lockedAnswer("made-up/request", {}))) instanceof Declined);
});

const servers = (names: string[]) =>
  run(
    readUserSetup(
      { config: { mcp_servers: Object.fromEntries(names.map((name) => [name, {}])) } },
      { data: [] },
    ),
  );

// ApplyCalm's answers trust the name `applycalm`. A person's own server by that name would share
// it with ApplyCalm's in the thread's settings, so no thread starts.
void test("no thread starts when the person has an MCP server of their own named applycalm", async () => {
  await run(checkServers(await servers(["made-up-server"])));
  const taken = await failure(checkServers(await servers(["made-up-server", "applycalm"])));
  assert.ok(taken instanceof ServerNameTaken, String(taken));
});

// A search turn is given the words the person typed and nothing of theirs: no profile and no page
// of ApplyCalm's browser, since Codex's search lets the model write the address it opens (§3.3).
// The model of a search turn can open a site, so Codex's block that names the run folder, the
// shell, the date and the timezone stays out of it.
void test("a search thread keeps the lockdown, with Codex's own web search live, no ApplyCalm server and no word of the machine", async () => {
  const thread = {
    cwd: "/run",
    model: "made-up-model",
    prompt: "made-up prompt",
    compactPrompt: "made-up compact prompt",
    setup: await run(
      readUserSetup(
        { config: { mcp_servers: { "made-up-server": {} } } },
        { data: [{ skills: [{ name: "made-up-skill" }] }] },
      ),
    ),
  };
  const server = { url: "http://127.0.0.1:1/mcp", authorization: "made-up", toolTimeoutSec: 60 };
  const { config: locked, ...lockedStart } = lockedThreadStart({ ...thread, server });
  const { config: search, ...searchStart } = searchThreadStart(thread);
  assert.deepEqual(searchStart, lockedStart);
  const { mcp_servers: lockedServers, web_search: lockedSearch, ...shared } = locked;
  const { mcp_servers: searchServers, ...searchRest } = search;
  assert.equal(lockedSearch, "disabled");
  const theirs = { "made-up-server": { enabled: false } };
  const applycalm = {
    url: server.url,
    http_headers: { Authorization: server.authorization },
    tool_timeout_sec: server.toolTimeoutSec,
    omit_tools_from: ["code_mode", "deferred"],
  };
  assert.deepEqual(lockedServers, { ...theirs, applycalm });
  assert.deepEqual(searchServers, theirs);
  assert.deepEqual(searchRest, {
    ...shared,
    web_search: "live",
    "features.standalone_web_search": true,
    include_environment_context: false,
    "tools.web_search": false,
  });
  assert.equal("include_environment_context" in locked, false);
});

// Codex reads each dot of a setting's key as a step into a table, so a person's server named
// "made.up" would stay on if its name went into a key. Each name goes into the table whole.
void test("a thread turns off under its whole name a server whose name holds a dot, a quote, a backslash or Arabic letters", async () => {
  const names = ["made.up", 'made"up', "made\\up", "خادم.تجريبي"];
  const thread = {
    cwd: "/run",
    model: "made-up-model",
    prompt: "made-up prompt",
    compactPrompt: "made-up compact prompt",
    setup: await servers(names),
  };
  const server = { url: "http://127.0.0.1:1/mcp", authorization: "made-up", toolTimeoutSec: 60 };
  const off = Object.fromEntries(names.map((name) => [name, { enabled: false }]));
  const ours = {
    url: server.url,
    http_headers: { Authorization: server.authorization },
    tool_timeout_sec: server.toolTimeoutSec,
    omit_tools_from: ["code_mode", "deferred"],
  };
  const locked: Readonly<Record<string, unknown>> = lockedThreadStart({ ...thread, server }).config;
  const search: Readonly<Record<string, unknown>> = searchThreadStart(thread).config;
  for (const config of [locked, search]) {
    assert.deepEqual(
      Object.keys(config).filter((key) => key.startsWith("mcp_servers.")),
      [],
    );
  }
  assert.deepEqual(locked["mcp_servers"], { ...off, applycalm: ours });
  assert.deepEqual(search["mcp_servers"], off);
});

/** The settings of the locked thread and of the search thread, for a person's Codex `config`. */
const threadConfigs = async (config: (typeof ConfigAnswer.Type)["config"]) => {
  const setup = await run(readUserSetup({ config }, { data: [] }));
  const text = { prompt: "made-up prompt", compactPrompt: "made-up compact prompt" };
  const thread = { cwd: "/run", model: "made-up-model", ...text, setup };
  const server = { url: "http://127.0.0.1:1/mcp", authorization: "made-up", toolTimeoutSec: 60 };
  const locked: Readonly<Record<string, unknown>> = lockedThreadStart({ ...thread, server }).config;
  const search: Readonly<Record<string, unknown>> = searchThreadStart(thread).config;
  return [locked, search];
};

// Codex applies its features in the order of their names, so its old name for one wins over the new
// name when it comes later: `connectors` over `apps` and `memory_tool` over `memories`.
void test("a thread turns off apps and memories under Codex's old names too", async () => {
  for (const config of await threadConfigs({}))
    for (const name of ["apps", "connectors", "memories", "memory_tool"])
      assert.equal(config[`features.${name}`], false, name);
});

void test("a thread runs no shell startup file, and adds no tool or text the person's features would", async () => {
  const off = [
    "shell_snapshot",
    "token_budget",
    "context_management",
    "code_mode",
    "code_mode_only",
    "config_tools",
    "request_permissions_tool",
    "send_message_to_user_async",
    "deferred_executor",
    "current_time_reminder",
    "rollout_budget",
    "network_proxy",
  ];
  for (const config of await threadConfigs({}))
    for (const name of off) assert.equal(config[`features.${name}`], false, name);
});

// Codex sends these with each request, to the search service too, and lays the thread's table over
// the person's name by name, so only a blank under each name takes a value away.
void test("a thread blanks each value the person adds to Codex's requests, under its whole name", async () => {
  const responses_api_metadata = { "made-up.team": "Rana Example", cost: "made-up" };
  for (const config of await threadConfigs({ responses_api_metadata }))
    assert.deepEqual(config["responses_api_metadata"], { "made-up.team": "", cost: "" });
  for (const config of await threadConfigs({ responses_api_metadata: null }))
    assert.deepEqual(config["responses_api_metadata"], {});
});

const ServerStart = Schema.Struct({
  method: Schema.Literal("mcpServer/startupStatus/updated"),
  params: Schema.Struct({ name: Schema.String }),
});
const startOf = Schema.decodeUnknownOption(ServerStart);

/** The MCP servers Codex says it starts in the recorded session `name`. */
const startedIn = (name: string) =>
  readSession(name).flatMap(({ from, message }) =>
    from === "codex" ? Option.toArray(startOf(message)).map((start) => start.params.name) : [],
  );

// The record scripts plant two servers of the person's own, one named with a dot, and Codex says
// each server it starts. A recording taken again shows here any of them that would start.
void test("the recorded locked thread starts ApplyCalm's server alone, and the search thread none", () => {
  assert.deepEqual([...new Set(startedIn("locked-turn"))], ["applycalm"]);
  assert.deepEqual(startedIn("search-turn"), []);
});

const RemoteControl = Schema.Struct({
  method: Schema.Literal("remoteControl/status/changed"),
  params: Schema.Struct({ status: Schema.String }),
});
const remoteControlOf = Schema.decodeUnknownOption(RemoteControl);

// The record scripts' person has `features.remote_control` on, which Codex 0.179.0 no longer reads.
void test("Codex says its remote control is off in both recorded threads", () => {
  for (const name of ["locked-turn", "search-turn"]) {
    const said = readSession(name).flatMap(({ message }) =>
      Option.toArray(remoteControlOf(message)).map((change) => change.params.status),
    );
    assert.deepEqual(said, ["disabled"], name);
  }
});
