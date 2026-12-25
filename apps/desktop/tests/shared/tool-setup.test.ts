import { deepEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { ToolChangeSchema, withTool } from "../../src/shared/tool-setup.ts";
import { isSettings, parseSettings, type Settings } from "../../src/shared/settings.ts";

const first: Settings = { language: "en", appearance: "system" };
const HOME = "/people/dana";
const change = Schema.decodeUnknownSync(ToolChangeSchema);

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

void test("Codex's path stays where every build looks for it", () => {
  const saved = withTool(first, { provider: "codex", path: "~/codex", home: "/work" }, HOME);
  equal(saved.codexPath, "/people/dana/codex");
  deepEqual(saved.tools, { codex: { home: "/work" } });
  deepEqual(withTool(saved, { provider: "codex", path: "", home: "" }, HOME), first);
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
    { variables: [variable, variable] },
    { variables: [{ name: "PLAIN", sensitive: false }] },
    { path: "/bin/pi\nrm" },
    { variables: [{ ...variable, value: "a\0b" }] },
  ])
    throws(() => change({ provider: "pi", ...wrong }));
});
