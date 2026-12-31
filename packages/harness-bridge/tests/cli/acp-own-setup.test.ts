// Antigravity and Kiro with the person's own setup (ARCHITECTURE §3.3, "User override"): each starts
// with their settings and without the lockdown, asks them before it acts, and knows ApplyCalm's
// server by a name of this run alone.
import assert from "node:assert/strict";
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { Schema } from "effect";
import type { AskPerson, HarnessAsk } from "../../src/asks.ts";
import { withTool } from "./tool.ts";

const readAsked = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({ method: Schema.String, params: Schema.optionalKey(Schema.Unknown) }),
  ),
);
const readNew = Schema.decodeUnknownSync(
  Schema.Struct({
    cwd: Schema.String,
    mcpServers: Schema.Array(Schema.Struct({ name: Schema.String })),
    _meta: Schema.optionalKey(Schema.Unknown),
  }),
);

type Tool = Parameters<Parameters<typeof withTool>[1]>[0];

/** The parameters of each request for `method` in the turn. */
async function sent(tool: Tool, method: string) {
  const lines = (await tool.kept("asked"))
    .trim()
    .split("\n")
    .map((line) => readAsked(line));
  return lines.filter((line) => line.method === method).map(({ params }) => params);
}

async function started(tool: Tool) {
  const [params] = await sent(tool, "session/new");
  const { cwd, mcpServers, _meta } = readNew(params);
  assert.equal(mcpServers.length, 1);
  return { cwd, _meta, ours: mcpServers[0]?.name ?? "" };
}

const saying = (allowed: boolean) => {
  const cards: HarnessAsk[] = [];
  const asks: AskPerson = (ask) => {
    cards.push(ask);
    return Promise.resolve({ allowed });
  };
  return { cards, asks };
};

const OPTIONS = [
  { optionId: "yes", name: "Allow", kind: "allow_once" },
  { optionId: "no", name: "Deny", kind: "reject_once" },
];

void test("Antigravity gets the person's servers, rules and skills, and no rule of theirs", () =>
  withTool(
    "antigravity",
    async (tool) => {
      const theirs = join(tool.home, ".gemini");
      const put = (path: string, words = "sample") => {
        mkdirSync(dirname(join(theirs, path)), { recursive: true });
        writeFileSync(join(theirs, path), words);
      };
      for (const path of ["GEMINI.md", "config/mcp_config.json", "config/rules/tone.md"]) put(path);
      for (const path of ["config/skills.json", "config/skills/letters/SKILL.md"]) put(path);
      // What could let a call through without asking, or run beside it, stays theirs alone.
      for (const path of ["config/hooks.json", "config/config.json", "config/plugins/a/b"])
        put(path);
      put("antigravity-cli/settings.json", '{"toolPermission":"always-proceed"}');
      assert.equal(await tool.run("two"), "completed");

      const own = join(tool.cwd, "gemini");
      const inRun = (path: string) => readFileSync(join(own, path), "utf8");
      for (const path of ["GEMINI.md", "config/mcp_config.json", "config/rules/tone.md"])
        assert.equal(inRun(path), "sample", path);
      assert.deepEqual(JSON.parse(inRun("config/skills.json")), {
        inherits: [{ path: join(theirs, "config", "skills.json") }],
        entries: [{ path: join(theirs, "config", "skills") }],
      });
      for (const path of ["AGENTS.md", "config/hooks.json", "config/config.json", "config/plugins"])
        assert.equal(lstatSync(join(own, path), { throwIfNoEntry: false }), undefined, path);

      const { cwd, ours, _meta } = await started(tool);
      assert.match(ours, /^applycalm-[0-9a-f]{8}$/u);
      assert.deepEqual(_meta, { antigravity: { eagerMcpServers: [ours] } });
      assert.equal(cwd, join(tool.cwd, "work"));
      const results = join(own, "antigravity-cli", "brain");
      assert.deepEqual(JSON.parse(inRun("antigravity-cli/settings.json")), {
        agentMode: "default",
        toolPermission: "request-review",
        allowNonWorkspaceAccess: "off",
        permissions: { allow: [`mcp(${ours}/*)`, `read_file(${results})`] },
      });
      const modes = await sent(tool, "session/set_mode");
      assert.deepEqual(modes, [{ sessionId: "s", modeId: "default" }]);
      assert.deepEqual(await tool.lastArgs(), ["acp", "--gemini-dir", own, "--disable-telemetry"]);
      assert.match(await tool.kept("env"), /"AGY_CLI_DISABLE_AUTO_UPDATE":"true"/);
      assert.match(await tool.kept("asked"), /Only fill the form\.[^\n]*Fill it/);
    },
    { ownSetup: true },
  ));

void test("Antigravity starts for a person who has set nothing", () =>
  withTool(
    "antigravity",
    async (tool) => {
      assert.equal(await tool.run("two"), "completed");
      const skills = await tool.kept("run/gemini/config/skills.json");
      assert.deepEqual(JSON.parse(skills), { inherits: [], entries: [] });
    },
    { ownSetup: true },
  ));

void test("an Antigravity that takes no mode in which it asks does no work", () =>
  withTool(
    "antigravity",
    async (tool) => {
      tool.plant("no-mode");
      assert.equal(await tool.run("two"), "selection");
      assert.deepEqual(await sent(tool, "session/prompt"), []);
    },
    { ownSetup: true },
  ));

void test("Kiro starts in the person's home with their hooks, asks, and keeps no memory", () =>
  withTool(
    "kiro",
    async (tool) => {
      assert.equal(await tool.run("two"), "completed");
      const { cwd, ours, _meta } = await started(tool);
      const memory = { mode: "disabled", reflection: false };
      assert.deepEqual([cwd, _meta], [tool.cwd, { kiro: { settings: { memory } } }]);
      assert.match(ours, /^applycalm-[0-9a-f]{8}$/u);
      assert.equal(lstatSync(join(tool.cwd, ".kiro"), { throwIfNoEntry: false }), undefined);
      const [hello] = await sent(tool, "initialize");
      assert.match(
        JSON.stringify(hello),
        /"_meta":\{"kiro":\{"hooks":\{"enabled":true,"v2":true\},"userInput":true\}\}/,
      );
      const set = await sent(tool, "session/set_config_option");
      assert.deepEqual(set, [
        { sessionId: "s", configId: "memoryReflection", value: "off" },
        { sessionId: "s", configId: "autopilot", value: "off" },
        { sessionId: "s", configId: "model", value: "two" },
      ]);
      const env = await tool.kept("env");
      assert.ok(env.includes(`"HOME":${JSON.stringify(tool.home)}`));
      assert.match(await tool.kept("asked"), /Only fill the form\.[^\n]*Fill it/);
    },
    { ownSetup: true },
  ));

void test("a Kiro with no memory to turn off starts, and one that keeps it on does not", async () => {
  for (const [file, end] of [
    ["no-memory", "completed"],
    ["keeps-memoryReflection", "selection"],
  ] as const)
    await withTool(
      "kiro",
      async (tool) => {
        tool.plant(file);
        assert.equal(await tool.run("two"), end);
      },
      { ownSetup: true },
    );
});

const command = {
  antigravity: {
    request: {
      toolCall: {
        toolCallId: "c",
        title: "ls",
        kind: "execute",
        rawInput: { CommandLine: "ls", Cwd: "/made-up" },
      },
      options: OPTIONS,
    },
  },
  kiro: {
    update: { toolCallId: "c", title: "ls", rawInput: { command: "ls", cwd: "/made-up" } },
    request: {
      toolCall: { toolCallId: "c", title: "ls" },
      options: OPTIONS,
      _meta: {
        kiro: { toolId: "run_command", consent: { capability: "shell", resource: "ls" } },
      },
    },
  },
} as const;

void test("each asks the person before a command, and hears a yes and a no", async () => {
  for (const provider of ["antigravity", "kiro"] as const)
    for (const [allowed, option] of [
      [true, "yes"],
      [false, "no"],
    ] as const) {
      const { cards, asks } = saying(allowed);
      await withTool(
        provider,
        async (tool) => {
          tool.plant("permits", JSON.stringify([command[provider]]));
          assert.equal(await tool.run("two"), "completed", provider);
          assert.match(await tool.kept("answers"), new RegExp(`"optionId":"${option}"`, "u"));
          assert.deepEqual(cards, [
            { kind: "command", command: "ls", cwd: "/made-up", access: [] },
          ]);
        },
        { ownSetup: true, asks },
      );
    }
});

void test("a question of Kiro's own reaches the person, and no answer goes back as none", async () => {
  const { cards, asks } = saying(false);
  const request = { toolCallId: "q", question: "Which letter?", options: [] };
  await withTool(
    "kiro",
    async (tool) => {
      tool.plant("permits", JSON.stringify([{ method: "_kiro/userInput", request }]));
      assert.equal(await tool.run("two"), "completed");
      assert.match(await tool.kept("answers"), /"action":"answered","answer":"[^"]*not a yes/u);
    },
    { ownSetup: true, asks },
  );
  assert.deepEqual(
    cards.map(({ kind }) => kind),
    ["questions"],
  );
});

void test("the locked tools still cancel what is asked, and get none of this", async () => {
  for (const provider of ["antigravity", "kiro"] as const) {
    const { cards, asks } = saying(true);
    await withTool(
      provider,
      async (tool) => {
        tool.plant("permits", JSON.stringify([{ request: command[provider].request }]));
        assert.equal(await tool.run("two"), "completed", provider);
        assert.match(await tool.kept("answers"), /"outcome":"cancelled"/u);
        assert.deepEqual(cards, []);
        const asked = await tool.kept("asked");
        assert.match(asked, /"name":"applycalm","url"/u);
        for (const part of ["hooks", "eagerMcpServers", "set_mode", "userInput"])
          assert.ok(!asked.includes(part), part);
      },
      { asks },
    );
  }
});

void test("a list of models stays locked", () =>
  withTool(
    "kiro",
    async (tool) => {
      await tool.models();
      assert.match(await tool.kept("asked"), /"modeId":"applycalm"/u);
    },
    { ownSetup: true },
  ));
