import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { Declined } from "../../src/codex/client.ts";
import {
  checkProvider,
  launchArguments,
  lockedAnswer,
  lockedCatalog,
  ModelNotInCatalog,
  probeLaunchArguments,
  ProviderNotConfirmed,
  readUserSetup,
  checkServers,
  ServerNameTaken,
} from "../../src/codex/lockdown.ts";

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

const setup = (provider: string | null, address: string | null) =>
  readUserSetup({ config: { model_provider: provider, openai_base_url: address } }, { data: [] });

void test("OpenAI's own service needs no confirmation, and any other provider does", async () => {
  await run(checkProvider(setup(null, null), undefined));
  await run(checkProvider(setup("openai", null), undefined));
  const other = await failure(checkProvider(setup("made-up-provider", null), undefined));
  assert.ok(other instanceof ProviderNotConfirmed);
  assert.equal(other.name, "made-up-provider");
});

void test("a confirmation holds only for the very provider and address the person confirmed", async () => {
  const confirmed = { name: "made-up-provider", address: "http://made-up.invalid/v1" };
  await run(checkProvider(setup(confirmed.name, confirmed.address), confirmed));
  const moved = await failure(
    checkProvider(setup(confirmed.name, "http://other.invalid/v1"), confirmed),
  );
  assert.ok(moved instanceof ProviderNotConfirmed);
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
  readUserSetup(
    { config: { mcp_servers: Object.fromEntries(names.map((name) => [name, {}])) } },
    { data: [] },
  );

// ApplyCalm's answers trust the name `applycalm`. A person's own server by that name would share
// it with ApplyCalm's in the thread's settings, so no thread starts.
void test("no thread starts when the person has an MCP server of their own named applycalm", async () => {
  await run(checkServers(servers(["made-up-server"])));
  const taken = await failure(checkServers(servers(["made-up-server", "applycalm"])));
  assert.ok(taken instanceof ServerNameTaken, String(taken));
});
