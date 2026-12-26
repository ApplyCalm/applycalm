import { deepEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { toolChangeOn, toolSetupOf, withTool } from "../../src/shared/tool-setup.ts";
import { isSettings, parseSettings, type Settings } from "../../src/shared/settings.ts";

const first: Settings = { language: "en", appearance: "system" };
const HOME = "/people/dana";
const change = Schema.decodeUnknownSync(toolChangeOn("linux"));

void test("a provider keeps what the person typed for it, beside the others'", () => {
  const one = withTool(
    first,
    { provider: "claude", path: " ~/bin/claude ", args: "--chrome" },
    HOME,
  );
  const both = withTool(one, { provider: "grok", home: "~" }, HOME);
  deepEqual(both.tools, {
    claude: { path: "/people/dana/bin/claude", args: "--chrome" },
    grok: { home: "/people/dana" },
  });
  equal(isSettings(both), true);
  deepEqual(parseSettings(JSON.parse(JSON.stringify(both))), both);
});

void test("an empty field takes the saved one away, and a provider with none leaves the settings", () => {
  const saved = withTool(first, { provider: "claude", path: "/bin/claude", args: "-v" }, HOME);
  const less = withTool(saved, { provider: "claude", path: "" }, HOME);
  deepEqual(less.tools, { claude: { args: "-v" } });
  deepEqual(withTool(less, { provider: "claude", args: " " }, HOME), first);
});

void test("the arguments are kept as typed, with a space that belongs to the last one", () => {
  const args = String.raw`--note one\ `;
  deepEqual(withTool(first, { provider: "claude", args }, HOME).tools, { claude: { args } });
});

void test("Codex's path stays where every build looks for it", () => {
  const saved = withTool(first, { provider: "codex", path: "~/codex", home: "/work" }, HOME);
  equal(saved.codexPath, "/people/dana/codex");
  deepEqual(saved.tools, { codex: { home: "/work" } });
  deepEqual(withTool(saved, { provider: "codex", path: "", home: "" }, HOME), first);
});

void test("the models a person typed are kept whole, and an empty list takes them away", () => {
  const models = [{ id: "claude/made-up", name: "Mine" }, { id: "claude/other" }];
  const saved = withTool(first, { provider: "claude", models }, HOME);
  deepEqual(saved.tools, { claude: { models } });
  equal(isSettings(saved), true);
  const more = withTool(saved, { provider: "claude", args: "-v" }, HOME);
  deepEqual(more.tools, { claude: { args: "-v", models } });
  deepEqual(withTool(saved, { provider: "claude", models: [] }, HOME), first);
});

void test("an account goes with Codex's own models until it has a field of its own", () => {
  const id = "codex-00000000-0000-4000-8000-000000000001";
  const own = [{ id: "made-up" }];
  const one = {
    ...first,
    codexAccounts: [{ id, name: "Work" }],
    tools: { codex: { models: own } },
  };
  deepEqual(toolSetupOf(one, id), { models: own });
  const both = [...own, { id: "made-up-too" }];
  const two = withTool(one, { provider: "codex", setup: id, models: both }, HOME);
  deepEqual(toolSetupOf(two, id), { models: both });
  deepEqual(toolSetupOf(two, "codex"), { models: own });
});

void test("a model no pick of the provider could name is refused", () => {
  equal(change({ provider: "claude", models: [{ id: "claude/opus" }] }).provider, "claude");
  for (const id of ["opus", "grok/opus", "claude/", "claude/a b", "claude/-v", "claude/a\nb"])
    throws(() => change({ provider: "claude", models: [{ id }] }), id);
  throws(() => change({ provider: "pi", models: [{ id: "elsewhere/model" }] }));
  throws(() => change({ provider: "codex", models: [{ id: "one" }, { id: "one" }] }));
});

void test("a sensitive value never reaches the settings", () => {
  const variables = [
    { name: "TOKEN", sensitive: true, value: "made-up" },
    { name: "BASE_URL", sensitive: false, value: "https://ai.example" },
  ];
  const saved = withTool(first, { provider: "kiro", variables }, HOME);
  deepEqual(saved.tools?.kiro?.variables, [
    { name: "TOKEN", sensitive: true },
    { name: "BASE_URL", sensitive: false, value: "https://ai.example" },
  ]);
  const leaked = { ...saved, tools: { kiro: { variables } } };
  equal(isSettings(leaked), false);
});

void test("a change that cannot work is refused", () => {
  const variable = { name: "GOOD_NAME", sensitive: false, value: "1" };
  equal(change({ provider: "pi", variables: [variable] }).provider, "pi");
  for (const wrong of [
    { args: `--note "never closed` },
    { variables: [{ ...variable, name: "2BAD" }] },
    { variables: [{ ...variable, name: "" }] },
    // No plain object holds a value under this name, so it would be lost without a word.
    { variables: [{ ...variable, name: "__proto__" }] },
    { variables: [variable, variable] },
    { variables: [{ name: "PLAIN", sensitive: false }] },
    { path: "/bin/pi\nrm" },
    { variables: [{ ...variable, value: "a\0b" }] },
  ])
    throws(() => change({ provider: "pi", ...wrong }));
});

void test("two spellings of one name are refused on Windows, where they are one variable", () => {
  const variables = ["TOKEN", "token"].map((name) => ({ name, sensitive: false, value: "1" }));
  throws(() => Schema.decodeUnknownSync(toolChangeOn("win32"))({ provider: "pi", variables }));
  deepEqual(change({ provider: "pi", variables }).variables, variables);
});
