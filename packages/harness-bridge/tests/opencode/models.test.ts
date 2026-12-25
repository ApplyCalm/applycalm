import assert from "node:assert/strict";
import { test } from "node:test";
import { eligibleModels, directProviders } from "../../src/opencode/models.ts";

const deepseek = "opencode/deepseek-v4.1-flash-free";
const hy = "opencode/hy4-flash-free";
const models = [
  deepseek,
  "opencode/nemotron-3.5-lightning-free",
  "opencode/deepseek-v4.1-flash",
  "openai/gpt-6.1-sol",
  hy,
  "opencode-go/hy4-flash-free",
  "sample/looks-free",
  "anthropic/claude-sonnet-5-5",
  "opencode/big-pickle",
  "openai/../x",
  "openai/{env:HOME}",
];

await test("free requires an eligible public model in a signed-out OpenCode catalog", () => {
  assert.deepEqual(eligibleModels("free", models, []), [deepseek, hy]);
  assert.deepEqual(eligibleModels("free", ["opencode/unreviewed-free"], []), []);
  assert.deepEqual(eligibleModels("free", ["openai/gpt-6.1-sol"], ["openai"]), []);
});

await test("direct providers require only stored API keys with no sign-in failure", () => {
  const key = { type: "credential", method: "key" };
  const oauth = { type: "credential", method: "oauth" };
  const connections = JSON.stringify([
    { id: "openai", connections: [key] },
    { id: "anthropic", connections: [key, oauth] },
    { id: "mistral", connections: [{ ...key, status: { status: "needs_auth" } }] },
    { id: "opencode", connections: [key] },
    { id: "xai", connections: [] },
    { id: "deepseek", connections: [{ type: "env", name: "KEY" }] },
  ]);
  const providers = directProviders(connections);
  assert.deepEqual(providers, ["openai"]);
  assert.deepEqual(eligibleModels("direct", models, providers), ["openai/gpt-6.1-sol"]);
  assert.deepEqual(eligibleModels("direct", models, []), []);
  assert.throws(() => directProviders("invalid"));
});

const env = (name: string) => ({ type: "env", name });

await test("a key in a variable the person typed connects its provider, and any other does not", () => {
  const key = { type: "credential", method: "key" };
  const listed = JSON.stringify([
    { id: "openai", connections: [env("OPENAI_API_KEY")] },
    { id: "anthropic", connections: [key, env("ANTHROPIC_API_KEY")] },
    { id: "mistral", connections: [env("MISTRAL_API_KEY")] },
  ]);
  assert.deepEqual(directProviders(listed), []);
  assert.deepEqual(directProviders(listed, ["OPENAI_API_KEY", "ANTHROPIC_API_KEY"]), [
    "openai",
    "anthropic",
  ]);
});

await test("a typed key counts in any spelling on Windows alone", () => {
  const listed = JSON.stringify([{ id: "openai", connections: [env("OPENAI_API_KEY")] }]);
  assert.deepEqual(directProviders(listed, ["openai_api_key"], "win32"), ["openai"]);
  assert.deepEqual(directProviders(listed, ["openai_api_key"], "linux"), []);
});

await test("two keys for one upstream provider do not choose an account for a run", () => {
  const key = { type: "credential", method: "key" };
  const listed = JSON.stringify([{ id: "openai", connections: [key, key] }]);
  assert.deepEqual(directProviders(listed), []);
  assert.deepEqual(eligibleModels("direct", ["openai/sample"], directProviders(listed)), []);
});

await test("a duplicate sign-in or a stored TinyFish key cannot start a keyless search", async () => {
  const { keylessSearch } = await import("../../src/opencode/models.ts");
  const key = { type: "credential", method: "key" };
  const api = { id: "openai", connections: [key] };
  assert.deepEqual(directProviders(JSON.stringify([api, api])), []);
  assert.equal(keylessSearch(JSON.stringify([api])), true);
  assert.equal(keylessSearch(JSON.stringify([api, { id: "tinyfish", connections: [key] }])), false);
});

await test("the public catalog includes MiMo under the general policy and excludes all eight privacy exceptions", () => {
  const catalog = [
    "subq-savant-1.4-free",
    "tidepool-alpha-free",
    "hy4-flash-free",
    "iceman-free",
    "mimo-v2.6-flash-free",
    "nemotron-3.5-lightning-free",
    "big-pickle",
    "nemotron-3.5-super-vl-free",
    "flint-v1.1-free",
    "muse-ember-1.1-free",
    "deepseek-v4.1-flash-free",
  ].map((id) => "opencode/" + id);
  assert.deepEqual(eligibleModels("free", catalog, []), [
    hy,
    "opencode/mimo-v2.6-flash-free",
    deepseek,
  ]);
});
