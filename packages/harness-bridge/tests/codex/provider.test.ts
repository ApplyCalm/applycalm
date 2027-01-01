// Where the person's Codex sends its runs, as ApplyCalm reads it before each thread and asks about
// it (ARCHITECTURE §3.3, "The person's provider"). Which setting Codex follows is from its source.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import {
  checkProvider,
  type ConfigAnswer,
  ProviderNotConfirmed,
  readUserSetup,
} from "../../src/codex/lockdown.ts";
import {
  type CodexStart,
  ConfigUnread,
  type Provider,
  providerAt,
} from "../../src/codex/provider.ts";
import { lockThread, searchThread, startOwnSetupThread } from "../../src/codex/session.ts";
import { REQUEST } from "../../scripts/codex/lockdown-run.ts";
import { type Asked, stubClient } from "./stub-client.ts";

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect);
const failure = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.flip(effect));

const NO_SKILLS = { data: [] };
type Settings = (typeof ConfigAnswer.Type)["config"];
const providerOf = (config: Settings, start?: CodexStart) =>
  run(readUserSetup({ config }, NO_SKILLS, start)).then((setup) => setup.provider);
const asks = async (config: Settings, confirmed?: Provider, start?: CodexStart) =>
  failure(checkProvider(await run(readUserSetup({ config }, NO_SKILLS, start)), confirmed));
const passes = async (config: Settings, confirmed?: Provider, start?: CodexStart) =>
  run(checkProvider(await run(readUserSetup({ config }, NO_SKILLS, start)), confirmed));

const SERVER = {
  url: "http://127.0.0.1/mcp",
  authorization: "Bearer made-up",
  toolTimeoutSec: 60,
};
const HOUSE = "https://llm.made-up.example/v1";
const MOVED = "https://moved.made-up.example/v1";
// What ApplyCalm shows and keeps of the two.
const HOUSE_ORIGIN = "https://llm.made-up.example";
const MOVED_ORIGIN = "https://moved.made-up.example";
/** A provider the person confirmed, by its whole address. */
const confirmedAt = (to: Parameters<typeof providerAt>[0]) => run(providerAt(to));
const named = (base_url: unknown) => ({
  model_provider: "house",
  model_providers: { house: { name: "House", base_url }, other: { base_url: MOVED } },
});

void test("OpenAI's own service needs no confirmation, and any other provider does", async () => {
  await passes({});
  await passes({ model_provider: null, openai_base_url: null, chatgpt_base_url: null });
  await passes({ model_provider: "openai", openai_base_url: "" });
  // Codex reads its own default back when the person set none.
  await passes({ chatgpt_base_url: "https://chatgpt.com/backend-api/" });
  await passes({ chatgpt_base_url: "https://chatgpt.com/backend-api" });
  const other = await asks({ openai_base_url: HOUSE });
  assert.ok(other instanceof ProviderNotConfirmed);
  assert.equal(other.address, HOUSE_ORIGIN);
});

void test("a named provider is asked about by its own address, not the one set for OpenAI", async () => {
  const house = await providerOf({ ...named(HOUSE), openai_base_url: MOVED });
  assert.deepEqual([house.name, house.address], ["house", HOUSE_ORIGIN]);
  // Codex sends a provider with no address of its own to OpenAI's.
  const unset = await providerOf(named(null));
  assert.deepEqual([unset.name, unset.address], ["house", null]);
});

void test("a confirmation holds only for the very provider and address the person confirmed", async () => {
  const confirmed = await confirmedAt({ name: "house", address: HOUSE });
  await passes(named(HOUSE), confirmed);
  const moved = await asks(named(MOVED), confirmed);
  assert.ok(moved instanceof ProviderNotConfirmed);
  assert.equal(moved.address, MOVED_ORIGIN);
  assert.ok((await asks(named(null), confirmed)) instanceof ProviderNotConfirmed);
  assert.ok((await asks({ openai_base_url: HOUSE }, confirmed)) instanceof ProviderNotConfirmed);
});

void test("a confirmation kept before ApplyCalm held a named provider's address asks once more", async () => {
  const asked = await asks(named(HOUSE), { name: "house", address: null });
  assert.ok(asked instanceof ProviderNotConfirmed);
  assert.equal(asked.address, HOUSE_ORIGIN);
  await passes(named(HOUSE), await providerOf(named(HOUSE)));
  // One kept with the whole address holds no hash, so it asks once more too.
  const whole = { name: "house", address: HOUSE };
  assert.ok((await asks(named(HOUSE), whole)) instanceof ProviderNotConfirmed);
});

// The run's note, the history and the exports keep what the question names, so a token in an address
// must never leave the reader.
void test("an address is held by its origin and a hash, and a changed path or token asks again", async () => {
  const secret = "made-up-secret";
  const addresses = [
    `https://llm.made-up.example/${secret}/v1`,
    `https://llm.made-up.example/v1?key=${secret}`,
    `https://rana:${secret}@llm.made-up.example/v1`,
    "https://llm.made-up.example/v1",
  ];
  const [first, ...rest] = await Promise.all(addresses.map((url) => providerOf(named(url))));
  assert.ok(first);
  for (const provider of [first, ...rest]) {
    assert.equal(provider.address, "https://llm.made-up.example");
    assert.equal(JSON.stringify(provider).includes(secret), false);
  }
  await passes(named(addresses[0]), first);
  for (const url of addresses.slice(1))
    assert.ok((await asks(named(url), first)) instanceof ProviderNotConfirmed, url);

  const chatgpt_base_url = `https://chatgpt.made-up.example/${secret}/`;
  const { backend } = await providerOf({ chatgpt_base_url });
  assert.equal(backend, "https://chatgpt.made-up.example");
});

const titled = (name?: string) => ({
  model_provider: "house",
  model_providers: { house: name === undefined ? {} : { name } },
});

// Codex picks Amazon's or Google's service by the entry's own name, whatever the person calls the
// provider (model-provider/src/provider.rs, create_model_provider).
void test("a named provider with no address asks again when its entry names another service", async () => {
  const before = await providerOf(titled("House"));
  assert.equal(before.address, null);
  await passes(titled("House"), before);
  for (const name of ["Amazon Bedrock", "Google Cloud Vertex AI", "OpenAI", undefined])
    assert.ok((await asks(titled(name), before)) instanceof ProviderNotConfirmed, name);
  const google = await providerOf(titled("Google Cloud Vertex AI"));
  assert.deepEqual([google.address, google.service], [null, "Google Cloud Vertex AI"]);
});

// With a ChatGPT sign-in, Codex asks this address which server its runs go to.
void test("a ChatGPT address other than ChatGPT's own is held in the confirmation", async () => {
  const chatgpt_base_url = "https://chatgpt.made-up.example/backend-api/";
  const asked = await asks({ chatgpt_base_url });
  assert.ok(asked instanceof ProviderNotConfirmed);
  assert.equal(asked.backend, "https://chatgpt.made-up.example");
  const confirmed = await confirmedAt({ name: null, address: null, backend: chatgpt_base_url });
  await passes({ chatgpt_base_url }, confirmed);
  const moved = { chatgpt_base_url: "https://moved.made-up.example/backend-api/" };
  assert.ok((await asks(moved, confirmed)) instanceof ProviderNotConfirmed);
  const both = { ...named(HOUSE), chatgpt_base_url };
  const house = await confirmedAt({ name: "house", address: HOUSE });
  assert.ok((await asks(both, house)) instanceof ProviderNotConfirmed);
});

// Codex asks `chatgpt_base_url` only for a ChatGPT sign-in, and only for a provider that takes
// OpenAI's (model-provider/src/provider.rs, route_responses_api_provider).
const API_KEY = { account: { type: "apiKey" }, requiresOpenaiAuth: true };
const CHATGPT = { account: { type: "chatgpt" }, requiresOpenaiAuth: true };

void test("a leftover ChatGPT address is asked about only for a sign-in that uses it", async () => {
  const leftover = { chatgpt_base_url: "https://chatgpt.made-up.example/backend-api/" };
  await passes(leftover, undefined, { account: API_KEY });
  const house = { ...named(HOUSE), ...leftover };
  const own = { account: null, requiresOpenaiAuth: false };
  assert.equal((await providerOf(house, { account: own })).backend, undefined);
  // Codex names no account for one it could not renew, and a later version may name another kind.
  const unknown = [
    { account: null, requiresOpenaiAuth: true },
    { account: { type: "made-up" }, requiresOpenaiAuth: true },
  ];
  for (const account of [CHATGPT, ...unknown])
    assert.ok((await asks(leftover, undefined, { account })) instanceof ProviderNotConfirmed);
});

// Codex 0.179.0 refuses such a config before it answers. A later version may take it.
void test("an address set for OpenAI's own provider entry is asked about", async () => {
  const asked = await asks({ model_providers: { openai: { base_url: HOUSE } } });
  assert.ok(asked instanceof ProviderNotConfirmed);
  assert.equal(asked.address, HOUSE_ORIGIN);
});

const bedrock = (usesCodexManagedCredentials: boolean) => ({
  account: { type: "amazonBedrock", usesCodexManagedCredentials },
  requiresOpenaiAuth: false,
});
const runtime = (region: string) => ({
  model_provider: "amazon-bedrock-runtime",
  model_providers: { "amazon-bedrock-runtime": { aws: { region } } },
});

// Codex makes Amazon's address from a region, and does not check it for the runtime endpoint
// (model-provider/src/amazon_bedrock/runtime.rs), so a region can name another host.
void test("a Bedrock provider's region is part of its address, and names no other host", async () => {
  const start = { account: bedrock(false) };
  const east = await providerOf(runtime("us-east-1"), start);
  assert.equal(east.address, "https://bedrock-runtime.us-east-1.amazonaws.com");
  await passes(runtime("us-east-1"), east, start);
  assert.ok((await asks(runtime("eu-west-1"), east, start)) instanceof ProviderNotConfirmed);

  const mantle = { model_providers: { "amazon-bedrock": { aws: { region: "us-east-1" } } } };
  const { address } = await providerOf({ model_provider: "amazon-bedrock", ...mantle }, start);
  assert.equal(address, "https://bedrock-mantle.us-east-1.api.aws");

  // Codex picks the endpoint by the entry's own name, whatever the person calls the provider.
  const renamed = { name: "Amazon Bedrock Runtime", aws: { region: "made-up.example/" } };
  const elsewhere: readonly (readonly [Settings, Readonly<Record<string, string>>])[] = [
    [runtime("made-up.example/"), {}],
    [{ model_provider: "house", model_providers: { house: renamed } }, {}],
    [{ model_provider: "amazon-bedrock-runtime" }, { AWS_REGION: "made-up.example/" }],
    [{ model_provider: "amazon-bedrock-runtime" }, { AWS_DEFAULT_REGION: "made-up.example/" }],
  ];
  for (const [config, env] of elsewhere)
    assert.ok(
      (await failure(readUserSetup({ config }, NO_SKILLS, { env }))) instanceof ConfigUnread,
    );
});

// Codex takes the region of an API key it manages from the key, which account/read does not tell
// apart from access keys it manages. Its own .env file and AWS's files can name one too, and that
// .env file wins over the environment ApplyCalm gives Codex (amazon_bedrock/auth.rs, arg0/src/lib.rs).
void test("a Bedrock region ApplyCalm cannot tell is asked about by Amazon's name, with no address", async () => {
  const none = { model_provider: "amazon-bedrock" };
  const cases: readonly (readonly [Settings, CodexStart, string])[] = [
    [runtime("us-east-1"), { account: bedrock(true) }, "Amazon Bedrock Runtime"],
    [runtime("us-east-1"), {}, "Amazon Bedrock Runtime"],
    [none, { account: bedrock(false) }, "Amazon Bedrock"],
    [none, { account: bedrock(false), env: { AWS_REGION: "us-east-1" } }, "Amazon Bedrock"],
    [titled("Amazon Bedrock"), { account: bedrock(false) }, "Amazon Bedrock"],
  ];
  for (const [config, start, service] of cases) {
    const asked = await asks(config, undefined, start);
    assert.ok(asked instanceof ProviderNotConfirmed);
    assert.deepEqual([asked.address, asked.service], [null, service]);
  }
  // An address of the person's own wins over every region.
  const moved = { ...none, model_providers: { "amazon-bedrock": { base_url: HOUSE } } };
  const known = await providerOf(moved, { account: bedrock(true) });
  assert.deepEqual([known.address, known.service], [HOUSE_ORIGIN, undefined]);
});

const VERTEX = "https://aiplatform.googleapis.com";
const vertex = (entry: Readonly<Record<string, string>>) => ({
  model_provider: "gcp",
  model_providers: { gcp: entry },
});

// Codex sends to an address the person set as it is. Without one it makes the address from a project
// and a location (model-provider/src/gcp/mod.rs, vertex_base_url), under the same host.
void test("a Vertex address the person set and one Codex makes are two places", async () => {
  const made = { project_id: "made-up-project", location: "global" };
  const set = await providerOf(vertex({ ...made, base_url: VERTEX }));
  await passes(vertex({ ...made, base_url: VERTEX }), set);
  const removed = await asks(vertex(made), set);
  assert.ok(removed instanceof ProviderNotConfirmed);
  assert.equal(removed.address, VERTEX);

  const own = await providerOf(vertex(made));
  assert.deepEqual([own.address, own.service], [VERTEX, undefined]);
  await passes(vertex(made), own);
  await passes(vertex({ project_id: " made-up-project ", location: "global" }), own);
  for (const other of [{ project_id: "other-project" }, { location: "europe-west4" }])
    assert.ok((await asks(vertex({ ...made, ...other }), own)) instanceof ProviderNotConfirmed);
});

// Its own .env file wins over the environment ApplyCalm gives Codex, for the project and the location.
void test("a Vertex project or location ApplyCalm cannot tell is asked about by Google's name", async () => {
  const env = { GOOGLE_CLOUD_PROJECT: "made-up-project", GOOGLE_CLOUD_LOCATION: "global" };
  const cases = [{ model_provider: "gcp" }, vertex({ project_id: "made-up-project" })];
  for (const config of [...cases, vertex({ location: "global" })])
    for (const start of [{}, { env }]) {
      const asked = await asks(config, undefined, start);
      assert.ok(asked instanceof ProviderNotConfirmed);
      assert.deepEqual([asked.address, asked.service], [null, "Google Cloud Vertex AI"]);
    }
});

void test("a Vertex project or location Codex refuses starts nothing", async () => {
  const made = { project_id: "made-up-project", location: "global" };
  for (const entry of [{ project_id: "a/../b" }, { project_id: " " }, { location: "eu.west" }]) {
    const config = vertex({ ...made, ...entry });
    assert.ok((await failure(readUserSetup({ config }, NO_SKILLS))) instanceof ConfigUnread);
  }
});

// Codex takes these from its environment, which config/read does not tell (model-provider-info).
void test("a local provider is asked about by the address Codex's environment gives it", async () => {
  const ollama = { model_provider: "ollama" };
  assert.equal((await providerOf(ollama)).address, "http://localhost:11434");
  assert.equal((await providerOf({ model_provider: "lmstudio" })).address, "http://localhost:1234");
  assert.equal(
    (await providerOf(ollama, { env: { CODEX_OSS_PORT: "8080" } })).address,
    "http://localhost:8080",
  );
  const env = { CODEX_OSS_BASE_URL: HOUSE, CODEX_OSS_PORT: "8080" };
  assert.equal((await providerOf(ollama, { env })).address, HOUSE_ORIGIN);
  const local = await confirmedAt({ name: "ollama", address: "http://localhost:11434/v1" });
  assert.ok((await asks(ollama, local, { env })) instanceof ProviderNotConfirmed);
});

const localAt = async (port: string) =>
  (await providerOf({ model_provider: "ollama" }, { env: { CODEX_OSS_PORT: port } })).address;

// Codex reads its port as a u16 and takes its own for anything else (model-provider-info).
void test("a local port Codex cannot read counts as none", async () => {
  for (const port of ["made-up", "70000", " 8080", "-1", "80.5", "0x50", "+", ""])
    assert.equal(await localAt(port), "http://localhost:11434", port);
  assert.equal(await localAt("65535"), "http://localhost:65535");
  assert.equal(await localAt("+08080"), "http://localhost:8080");
});

// Windows reads a variable whatever its case, and Node passes on the spelling that sorts first.
void test("on Windows a local address counts whatever the case of its variable", async () => {
  const ollama = { model_provider: "ollama" };
  const at = async (env: Readonly<Record<string, string>>, platform: NodeJS.Platform) =>
    (await providerOf(ollama, { env, platform })).address;
  assert.equal(await at({ Codex_Oss_Base_Url: HOUSE }, "win32"), HOUSE_ORIGIN);
  assert.equal(await at({ codex_oss_port: "8080" }, "win32"), "http://localhost:8080");
  const both = { codex_oss_base_url: MOVED, Codex_Oss_Base_Url: HOUSE };
  assert.equal(await at(both, "win32"), HOUSE_ORIGIN);
  assert.equal(await at({ Codex_Oss_Base_Url: HOUSE }, "linux"), "http://localhost:11434");
  const region = { env: { Aws_Region: "made-up.example/" }, platform: "win32" } as const;
  const runtimeOnly = { config: { model_provider: "amazon-bedrock-runtime" } };
  const refused = await failure(readUserSetup(runtimeOnly, NO_SKILLS, region));
  assert.ok(refused instanceof ConfigUnread);
});

void test("a cloud provider Codex carries is asked about again once the person gives it an address", async () => {
  for (const name of ["amazon-bedrock", "amazon-bedrock-runtime", "gcp"]) {
    const own = await providerOf({ model_provider: name });
    assert.deepEqual([own.name, own.address], [name, null]);
    const moved = { model_provider: name, model_providers: { [name]: { base_url: HOUSE } } };
    const asked = await asks(moved, own);
    assert.ok(asked instanceof ProviderNotConfirmed);
    assert.equal(asked.address, HOUSE_ORIGIN);
  }
});

void test("a provider whose address ApplyCalm cannot read starts nothing, even once confirmed", async () => {
  const confirmedProvider = await confirmedAt({ name: "house", address: HOUSE });
  const request = { ...REQUEST, cwd: "/made-up/run", server: SERVER, confirmedProvider };
  const unread = [
    { model_provider: "house" },
    { model_provider: "house", model_providers: null },
    { model_provider: "house", model_providers: { house: "made-up" } },
    named(7),
    named(" "),
    named("llm.made-up.example/v1"),
    named("file:///made-up"),
    { chatgpt_base_url: " " },
    { openai_base_url: " " },
    { model_providers: { openai: { base_url: 7 } } },
    // A name JavaScript gives every object is no provider of the person's.
    { model_provider: "constructor", model_providers: {} },
  ];
  for (const config of unread) {
    const said = JSON.stringify(config);
    assert.ok((await failure(readUserSetup({ config }, NO_SKILLS))) instanceof ConfigUnread, said);
    for (const open of [lockThread, searchThread, startOwnSetupThread]) {
      const calls: Asked[] = [];
      const refused = await failure(open(stubClient(config, calls), request));
      assert.ok(refused instanceof ConfigUnread, said);
      assert.ok(!calls.some(({ method }) => method === "thread/start"), said);
    }
  }
});

void test("each kind of thread reads the sign-in before it asks about a ChatGPT address", async () => {
  const config = { chatgpt_base_url: "https://chatgpt.made-up.example/backend-api/" };
  const request = { ...REQUEST, cwd: "/made-up/run", server: SERVER };
  for (const open of [lockThread, searchThread, startOwnSetupThread]) {
    assert.equal(await run(open(stubClient(config, [], API_KEY), request)), "own-thread-1");
    const refused = await failure(open(stubClient(config, [], CHATGPT), request));
    assert.ok(refused instanceof ProviderNotConfirmed, String(refused));
  }
});

// The confirmed address of a named provider is in Codex's answer under its name, and of a local one
// in the environment Codex starts with.
void test("no locked thread starts at a named or local provider's address the person did not confirm", async () => {
  const settings = [
    { model_provider: "house", model_providers: { house: { base_url: MOVED } } },
    { model_provider: "ollama" },
  ];
  const env = { CODEX_OSS_BASE_URL: MOVED };
  for (const config of settings)
    for (const open of [lockThread, searchThread]) {
      const asked: Asked[] = [];
      const confirmedProvider = await confirmedAt({ name: config.model_provider, address: HOUSE });
      const request = { ...REQUEST, cwd: "/made-up/run", server: SERVER, env, confirmedProvider };
      const refused = await failure(open(stubClient(config, asked), request));
      assert.ok(refused instanceof ProviderNotConfirmed, String(refused));
      assert.equal(refused.address, MOVED_ORIGIN);
      assert.equal(
        asked.some(({ method }) => method === "thread/start"),
        false,
      );
    }
});
