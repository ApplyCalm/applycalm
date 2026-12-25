// Several setups of one provider, each with a name and a tool of its own. Made-up data only.
import { deepEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import { Option, Schema } from "effect";
import { providerOfKey } from "../../src/shared/providers.ts";
import { isSettings, type Settings, SettingsChangeSchema } from "../../src/shared/settings.ts";
import { setupsOf } from "../../src/shared/setups.ts";
import { heldBy, toolChangeOn, toolSetupOf, withTool } from "../../src/shared/tool-setup.ts";

const HOME = "/people/dana";
const idOf = (provider: string, digit: number) =>
  `${provider}-${"11111111-1111-4111-8111-111111111111".replaceAll("1", String(digit))}`;
const WORK = idOf("claude", 2);
const ACCOUNT = idOf("codex", 3);
const first: Settings = { language: "en", appearance: "system" };
const several: Settings = {
  ...first,
  setups: [{ id: WORK, name: "Work" }],
  codexAccounts: [{ id: ACCOUNT, name: "Second" }],
};

const holds = (...ids: readonly string[]) =>
  isSettings({ ...first, setups: ids.map((id) => ({ id, name: "One" })) });

void test("a setup's id says whose it is", () => {
  equal(providerOfKey(WORK), "claude");
  equal(providerOfKey(ACCOUNT), "codex");
  equal(providerOfKey("pi"), "pi");
  equal(providerOfKey("claudette-1"), undefined);
});

void test("a provider's setups are the ones added to it, Codex's accounts among them", () => {
  deepEqual(setupsOf(several, "claude"), [{ id: WORK, name: "Work" }]);
  deepEqual(setupsOf(several, "codex"), [{ id: ACCOUNT, name: "Second" }]);
  deepEqual(setupsOf(several, "kiro"), []);
});

void test("what is typed for a setup stays its own, and the provider's own stays as it was", () => {
  const own = withTool(several, { provider: "claude", args: "--own", home: "~/own" }, HOME);
  const both = withTool(own, { provider: "claude", setup: WORK, args: "--work" }, HOME);
  deepEqual(toolSetupOf(both, WORK), { args: "--work" });
  deepEqual(toolSetupOf(both, "claude"), { args: "--own", home: "/people/dana/own" });
  equal(isSettings(both), true);
  deepEqual(withTool(both, { provider: "claude", setup: WORK, args: "" }, HOME), own);
});

void test("a Codex account goes with Codex's fields until one of its own is typed", () => {
  const variables = [{ name: "MADE_UP", sensitive: true }];
  const codex: Settings = {
    ...several,
    codexPath: "/bin/codex",
    tools: { codex: { args: "--all", home: "/own-home", variables } },
  };
  equal(heldBy(codex, ACCOUNT), "codex");
  // The folder is the own Codex's alone, and an empty path is Codex's.
  deepEqual(toolSetupOf(codex, ACCOUNT), { args: "--all", variables });
  const own = withTool(codex, { provider: "codex", setup: ACCOUNT, args: "" }, HOME);
  equal(heldBy(own, ACCOUNT), ACCOUNT);
  deepEqual(toolSetupOf(own, ACCOUNT), { variables });
  deepEqual(own.tools, codex.tools);
  const none = withTool(own, { provider: "codex", setup: ACCOUNT, variables: [] }, HOME);
  equal(heldBy(none, ACCOUNT), ACCOUNT);
  deepEqual(toolSetupOf(none, ACCOUNT), {});
  equal(isSettings(none), true);
});

void test("a change names a setup of its own provider", () => {
  const change = Schema.decodeUnknownSync(toolChangeOn("linux"));
  equal(change({ provider: "claude", setup: WORK, args: "" }).setup, WORK);
  throws(() => change({ provider: "grok", setup: WORK, args: "" }));
  throws(() => change({ provider: "claude", setup: "claude", args: "" }));
  throws(() => withTool(first, { provider: "claude", setup: WORK, args: "-v" }, HOME), /setup/u);
});

void test("the settings hold a setup once, and none of Codex beside its accounts", () => {
  equal(holds(WORK, idOf("claude", 4), idOf("pi", 5)), true);
  equal(holds(WORK, WORK), false);
  equal(holds(ACCOUNT), false);
  equal(holds("claude"), false);
});

void test("the fallback agent and the agent of new applications can run on a setup of their provider", () => {
  const given = Schema.decodeUnknownOption(SettingsChangeSchema);
  const takes = (change: object) => Option.isSome(given(change));
  const agent = { cli: "claude", model: "claude/opus", effort: null, serviceTier: null };
  equal(takes({ fallback: { ...agent, account: WORK } }), true);
  equal(takes({ fallback: { ...agent, account: ACCOUNT } }), false);
  equal(takes({ cliModel: "claude/opus", agentSetup: WORK }), true);
  equal(takes({ cliModel: "grok/sample", agentSetup: WORK }), false);
  equal(takes({ agentSetup: WORK }), false);
});
