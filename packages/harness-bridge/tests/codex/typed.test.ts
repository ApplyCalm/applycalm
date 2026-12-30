// The settings a person's launch arguments name, read as Codex reads them, and what the lockdown
// then leaves to the person.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isOn, isTyped, namesModels, typedSettings, withoutTyped } from "../../src/codex/typed.ts";

void test("each way Codex takes a setting names its path and its value", () => {
  const typed = typedSettings([
    "-c",
    'model="made-up"',
    "-cweb_search=live",
    "--config=tools.update_plan.enabled=true",
    "--enable",
    "shell_tool",
    "--disable=hooks",
    "--strict-config",
    '-c=notify=["say, it"]',
  ]);
  assert.deepEqual(Object.fromEntries(typed), {
    model: '"made-up"',
    web_search: "live",
    "tools.update_plan.enabled": "true",
    "features.shell_tool": "true",
    "features.hooks": "false",
    notify: '["say, it"]',
  });
  assert.ok(isOn(typed, "hooks", "shell_tool"));
  assert.equal(isOn(typed, "hooks", "apps"), false);
});

void test("an inline table names each setting in it and no other", () => {
  const typed = typedSettings([
    "--config",
    'mcp_servers={"made.up" = { command = "a,b", args = ["x", "y=z"] }, other.url = \'u\'}',
    "-c",
    "features={apps=true}",
  ]);
  assert.deepEqual(Object.fromEntries(typed), {
    "mcp_servers.made.up.command": '"a,b"',
    "mcp_servers.made.up.args": '["x", "y=z"]',
    "mcp_servers.other.url": "'u'",
    "features.apps": "true",
  });
  assert.ok(isTyped(typed, "mcp_servers.made.up"));
  assert.equal(isTyped(typed, "mcp_servers.made"), true);
  assert.equal(isTyped(typed, "mcp_servers.ot", "features.shell_tool"), false);
});

const OURS = {
  "features.apps": false,
  "features.connectors": false,
  "features.shell_tool": false,
  "agents.enabled": false,
  notify: [],
  compact_prompt: "ours",
  skills: { include_instructions: false, bundled: { enabled: false }, config: [{ name: "a" }] },
};

const displayed = (table: string) => [...typedSettings(["-c", `display=${table}`])];

void test("a quote inside a string ends it only where TOML says so", () => {
  assert.deepEqual(displayed(String.raw`{ name = "a 24\" desk", height = 5 }`), [
    ["display.name", String.raw`"a 24\" desk"`],
    ["display.height", "5"],
  ]);
  assert.deepEqual(displayed(String.raw`{ name = "ends in \\", height = 5 }`), [
    ["display.name", String.raw`"ends in \\"`],
    ["display.height", "5"],
  ]);
  // Single quotes take a backslash as it stands.
  assert.deepEqual(displayed(String.raw`{ name = 'C:\', height = 5 }`), [
    ["display.name", String.raw`'C:\'`],
    ["display.height", "5"],
  ]);
});

void test("a string between three quotes ends at the next three, and holds what stands in it", () => {
  for (const name of [
    '"""a 24" desk"""',
    String.raw`"""a 24\""" desk"""`,
    '"""ends in a quote""""',
    "'''it's'''",
    '"""24", width = 2, x = """',
    "'''it's, width = 2'''",
    '""',
    "''",
  ])
    assert.deepEqual(displayed(`{ name = ${name}, height = 5 }`), [
      ["display.name", name],
      ["display.height", "5"],
    ]);
});

void test("a string between three quotes that never ends holds all that follows", () => {
  for (const cut of [`"""a 24" desk", height = 5 }`, "'''it's, height = 5 }"])
    assert.deepEqual(
      [...typedSettings(["-c", `display={ name = ${cut}`]).keys()],
      ["display.name"],
    );
});

void test("the lockdown keeps every setting the person's arguments leave alone", () => {
  assert.deepEqual(withoutTyped(OURS, typedSettings([])), OURS);
  assert.deepEqual(withoutTyped(OURS, typedSettings(["-c", 'model="made-up"'])), OURS);
  const { "features.shell_tool": _, ...rest } = OURS;
  assert.deepEqual(withoutTyped(OURS, typedSettings(["--disable", "shell_tool"])), rest);
});

// Codex puts a whole table of ApplyCalm's in place of what the person typed inside it.
void test("a table the person types into goes setting by setting, or whole for a name with a dot", () => {
  const ours = {
    mcp_servers: {
      "made.up": { enabled: false },
      mine: { enabled: false },
      applycalm: { url: "u" },
    },
    "tools.web_search": false,
  };
  const typed = (...args: readonly string[]) => withoutTyped(ours, typedSettings(args));
  assert.deepEqual(typed("-c", 'mcp_servers.new.command="x"'), {
    mcp_servers: ours.mcp_servers,
    "tools.web_search": false,
  });
  const { "made.up": _, ...plain } = ours.mcp_servers;
  const without = withoutTyped(
    { ...ours, mcp_servers: plain },
    typedSettings(["-c", 'mcp_servers.new.command="x"']),
  );
  assert.deepEqual(without, {
    "mcp_servers.mine": { enabled: false },
    "mcp_servers.applycalm": { url: "u" },
    "tools.web_search": false,
  });
  assert.deepEqual(typed("-c", "tools.web_search.context_size=high"), {
    mcp_servers: ours.mcp_servers,
  });
  assert.deepEqual(typed("-c", "mcp_servers={}", "-c", "tools = { }"), ours);
});

const named = (...args: readonly string[]) => namesModels(typedSettings(args));

void test("only a model, a list of models or a provider the person types can name another model", () => {
  for (const setting of [
    "model=mine",
    "model_provider=mine",
    'model_providers.mine.name="Mine"',
    "model_catalog_json=/mine.json",
    "openai_base_url=https://models.example",
    "profile=mine",
  ])
    assert.ok(named("-c", setting), setting);
  for (const args of [[], ["--strict-config"], ["-c", "web_search=live"], ["--enable", "apps"]])
    assert.ok(!named(...args), args.join(" "));
});

void test("what the person switches on takes away what would still hold it back", () => {
  const on = (...args: readonly string[]) => Object.keys(withoutTyped(OURS, typedSettings(args)));
  const left = ["features.shell_tool", "notify", "compact_prompt", "skills"];
  assert.deepEqual(on("--enable", "apps", "--enable=multi_agent"), left);
  assert.deepEqual(on("-c", "skills.include_instructions=true"), Object.keys(OURS).slice(0, 6));
  assert.deepEqual(on("-c", "skills.include_instructions=false").slice(6), [
    "skills.bundled",
    "skills.config",
  ]);
  assert.equal(
    on("-c", 'experimental_compact_prompt_file="mine"').includes("compact_prompt"),
    false,
  );
  const { skills: _, ...others } = OURS;
  assert.deepEqual(withoutTyped(OURS, typedSettings(["-c", "skills.bundled.enabled=true"])), {
    ...others,
    "skills.include_instructions": false,
    "skills.config": [{ name: "a" }],
  });
});
