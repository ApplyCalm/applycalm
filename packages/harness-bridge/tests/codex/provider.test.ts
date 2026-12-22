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
import { type CodexStart, ConfigUnread, type Provider } from "../../src/codex/provider.ts";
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
  assert.equal(other.address, HOUSE);
});

void test("a named provider is asked about by its own address, not the one set for OpenAI", async () => {
  assert.deepEqual(await providerOf({ ...named(HOUSE), openai_base_url: MOVED }), {
    name: "house",
    address: HOUSE,
  });
  // Codex sends a provider with no address of its own to OpenAI's.
  assert.deepEqual(await providerOf(named(null)), { name: "house", address: null });
});

void test("a confirmation holds only for the very provider and address the person confirmed", async () => {
  const confirmed = { name: "house", address: HOUSE };
  await passes(named(HOUSE), confirmed);
  const moved = await asks(named(MOVED), confirmed);
  assert.ok(moved instanceof ProviderNotConfirmed);
  assert.equal(moved.address, MOVED);
  assert.ok((await asks(named(null), confirmed)) instanceof ProviderNotConfirmed);
  assert.ok((await asks({ openai_base_url: HOUSE }, confirmed)) instanceof ProviderNotConfirmed);
});

void test("a confirmation kept before ApplyCalm held a named provider's address asks once more", async () => {
  const asked = await asks(named(HOUSE), { name: "house", address: null });
  assert.ok(asked instanceof ProviderNotConfirmed);
  assert.equal(asked.address, HOUSE);
  await passes(named(HOUSE), { name: asked.name, address: asked.address });
});

// With a ChatGPT sign-in, Codex asks this address which server its runs go to.
void test("a ChatGPT address other than ChatGPT's own is held in the confirmation", async () => {
  const chatgpt_base_url = "https://chatgpt.made-up.example/backend-api/";
  const asked = await asks({ chatgpt_base_url });
  assert.ok(asked instanceof ProviderNotConfirmed);
  assert.equal(asked.backend, chatgpt_base_url);
  const confirmed = { name: null, address: null, backend: chatgpt_base_url };
  await passes({ chatgpt_base_url }, confirmed);
  const moved = { chatgpt_base_url: "https://moved.made-up.example/backend-api/" };
  assert.ok((await asks(moved, confirmed)) instanceof ProviderNotConfirmed);
  const both = { ...named(HOUSE), chatgpt_base_url };
  assert.ok((await asks(both, { name: "house", address: HOUSE })) instanceof ProviderNotConfirmed);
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
  assert.equal(asked.address, HOUSE);
});

const runtime = (region: string) => ({
  model_provider: "amazon-bedrock-runtime",
  model_providers: { "amazon-bedrock-runtime": { aws: { region } } },
});

// Codex makes Amazon's address from a region, and does not check it for the runtime endpoint
// (model-provider/src/amazon_bedrock/runtime.rs), so a region can name another host.
void test("a Bedrock provider's region is part of its address, and names no other host", async () => {
  const east = await providerOf(runtime("us-east-1"));
  assert.equal(east.address, "https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1");
  await passes(runtime("us-east-1"), east);
  assert.ok((await asks(runtime("eu-west-1"), east)) instanceof ProviderNotConfirmed);

  const mantle = { model_providers: { "amazon-bedrock": { aws: { region: "us-east-1" } } } };
  const { address } = await providerOf({ model_provider: "amazon-bedrock", ...mantle });
  assert.equal(address, "https://bedrock-mantle.us-east-1.api.aws/openai/v1");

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

// Codex takes these from its environment, which config/read does not tell (model-provider-info).
void test("a local provider is asked about by the address Codex's environment gives it", async () => {
  const ollama = { model_provider: "ollama" };
  assert.equal((await providerOf(ollama)).address, "http://localhost:11434/v1");
  assert.equal(
    (await providerOf({ model_provider: "lmstudio" })).address,
    "http://localhost:1234/v1",
  );
  assert.equal(
    (await providerOf(ollama, { env: { CODEX_OSS_PORT: "8080" } })).address,
    "http://localhost:8080/v1",
  );
  const env = { CODEX_OSS_BASE_URL: HOUSE, CODEX_OSS_PORT: "8080" };
  assert.equal((await providerOf(ollama, { env })).address, HOUSE);
  const local = { name: "ollama", address: "http://localhost:11434/v1" };
  assert.ok((await asks(ollama, local, { env })) instanceof ProviderNotConfirmed);
});

const localAt = async (port: string) =>
  (await providerOf({ model_provider: "ollama" }, { env: { CODEX_OSS_PORT: port } })).address;

// Codex reads its port as a u16 and takes its own for anything else (model-provider-info).
void test("a local port Codex cannot read counts as none", async () => {
  for (const port of ["made-up", "70000", " 8080", "-1", "80.5", "0x50", "+", ""])
    assert.equal(await localAt(port), "http://localhost:11434/v1", port);
  assert.equal(await localAt("65535"), "http://localhost:65535/v1");
  assert.equal(await localAt("+08080"), "http://localhost:8080/v1");
});

// Windows reads a variable whatever its case, and Node passes on the spelling that sorts first.
void test("on Windows a local address counts whatever the case of its variable", async () => {
  const ollama = { model_provider: "ollama" };
  const at = async (env: Readonly<Record<string, string>>, platform: NodeJS.Platform) =>
    (await providerOf(ollama, { env, platform })).address;
  assert.equal(await at({ Codex_Oss_Base_Url: HOUSE }, "win32"), HOUSE);
  assert.equal(await at({ codex_oss_port: "8080" }, "win32"), "http://localhost:8080/v1");
  const both = { codex_oss_base_url: MOVED, Codex_Oss_Base_Url: HOUSE };
  assert.equal(await at(both, "win32"), HOUSE);
  assert.equal(await at({ Codex_Oss_Base_Url: HOUSE }, "linux"), "http://localhost:11434/v1");
  const region = { env: { Aws_Region: "made-up.example/" }, platform: "win32" } as const;
  const runtimeOnly = { config: { model_provider: "amazon-bedrock-runtime" } };
  const refused = await failure(readUserSetup(runtimeOnly, NO_SKILLS, region));
  assert.ok(refused instanceof ConfigUnread);
});

void test("a cloud provider Codex carries is asked about by name until the person gives it an address", async () => {
  for (const name of ["amazon-bedrock", "amazon-bedrock-runtime", "gcp"]) {
    assert.deepEqual(await providerOf({ model_provider: name }), { name, address: null });
    const moved = { model_provider: name, model_providers: { [name]: { base_url: HOUSE } } };
    const asked = await asks(moved, { name, address: null });
    assert.ok(asked instanceof ProviderNotConfirmed);
    assert.equal(asked.address, HOUSE);
  }
});

void test("a provider whose address ApplyCalm cannot read starts nothing, even once confirmed", async () => {
  const unread = [
    { model_provider: "house" },
    { model_provider: "house", model_providers: null },
    { model_provider: "house", model_providers: { house: "made-up" } },
    named(7),
    named(" "),
    { chatgpt_base_url: " " },
    { openai_base_url: " " },
    { model_providers: { openai: { base_url: 7 } } },
    // A name JavaScript gives every object is no provider of the person's.
    { model_provider: "constructor", model_providers: {} },
  ];
  for (const config of unread)
    assert.ok(
      (await failure(readUserSetup({ config }, NO_SKILLS))) instanceof ConfigUnread,
      JSON.stringify(config),
    );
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
      const confirmedProvider = { name: config.model_provider, address: HOUSE };
      const request = { ...REQUEST, cwd: "/made-up/run", server: SERVER, env, confirmedProvider };
      const refused = await failure(open(stubClient(config, asked), request));
      assert.ok(refused instanceof ProviderNotConfirmed, String(refused));
      assert.equal(refused.address, MOVED);
      assert.equal(
        asked.some(({ method }) => method === "thread/start"),
        false,
      );
    }
});
