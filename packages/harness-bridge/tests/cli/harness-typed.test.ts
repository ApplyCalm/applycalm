// What a person types for the four command line tools: it reaches each as typed, in every start of
// a session, and wins over the lockdown. How ApplyCalm speaks to the tool stays as it is.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Typed } from "../../src/typed.ts";
import { withTool } from "./tool.ts";

const args = (...list: string[]): Typed => ({ args: list, variables: {} });
/** A model each stand-in finishes a turn with. */
const MODEL = { claude: "opus", grok: "grok-one" };

for (const provider of ["claude", "grok"] as const)
  void test(`the typed arguments and variables reach ${provider} as typed, after ApplyCalm's`, () =>
    withTool(
      provider,
      async (tool) => {
        assert.equal(await tool.run(MODEL[provider]), "completed");
        assert.deepEqual((await tool.lastArgs()).slice(-2), ["--sample", "two words"]);
        const env = await tool.kept("env");
        assert.ok(env.includes('"SAMPLE":"one two"'), env);
        // The computer's own keys still stay out.
        assert.ok(!env.includes("OPENAI_API_KEY"));
      },
      { typed: { args: ["--sample", "two words"], variables: { SAMPLE: "one two" } } },
    ));

void test("a typed permission or tool list of Claude Code takes the place of the lockdown's", async () => {
  await withTool(
    "claude",
    async (tool) => {
      // The stand-in names a shell among its tools here, which ends a turn with nothing typed.
      assert.equal(await tool.run("shell"), "completed");
      const given = await tool.lastArgs();
      assert.ok(!given.includes("--tools") && !given.includes("dontAsk"), given.join(" "));
      assert.ok(given.join(" ").includes("--allowedTools mcp__applycalm"));
      assert.deepEqual(given.slice(-2), ["--permission-mode", "acceptEdits"]);
    },
    { typed: args("--permission-mode", "acceptEdits") },
  );
  await withTool(
    "claude",
    async (tool) => {
      assert.equal(await tool.run("shell"), "completed");
      const given = await tool.lastArgs();
      assert.equal(given.filter((arg) => arg === "--tools").length, 1);
      assert.ok(given.includes("dontAsk"));
    },
    { typed: args("--tools", "Bash") },
  );
});

void test("Claude Code gets ApplyCalm's instructions beside a typed prompt", async () => {
  await withTool(
    "claude",
    async (tool) => {
      assert.equal(await tool.run("opus"), "completed");
      const given = (await tool.lastArgs()).join(" ");
      assert.match(given, /--append-system-prompt-file \S+prompt\.md/);
      assert.ok(!given.includes("--system-prompt-file"));
    },
    { typed: args("--system-prompt", "Mine") },
  );
  await withTool(
    "claude",
    async (tool) => {
      assert.equal(await tool.run("opus"), "completed");
      assert.ok(!(await tool.lastArgs()).join(" ").includes("prompt.md"));
      assert.match(await tool.kept("input"), /ApplyCalm task:\\nOnly fill the form\.[^]*Fill it/);
    },
    { typed: args("--system-prompt", "Mine", "--append-system-prompt=More") },
  );
});

void test("the way ApplyCalm speaks to Claude Code and to Grok stays when it is typed", async () => {
  await withTool(
    "claude",
    async (tool) => {
      assert.equal(await tool.run("opus"), "completed");
      const given = await tool.lastArgs();
      assert.equal(given.filter((arg) => arg === "--output-format").length, 1);
      assert.ok(!given.includes("text"));
      assert.equal(given.at(-1), "--chrome");
      assert.ok(!given.includes("--no-chrome"));
      const env = await tool.kept("env");
      assert.ok(env.includes("Bearer sample-token"), env);
    },
    {
      typed: {
        args: ["--print", "--output-format", "text", "--chrome"],
        variables: { APPLYCALM_MCP_AUTH: "other" },
      },
    },
  );
  await withTool(
    "grok",
    async (tool) => {
      assert.equal(await tool.run("grok-one"), "completed");
      const given = await tool.lastArgs();
      assert.equal(given.filter((arg) => arg === "--output-format").length, 1);
      assert.ok(!given.includes("Mine"));
    },
    { typed: args("--output-format=text", "-p", "Mine") },
  );
});

void test("an argument that would end Antigravity or Kiro before a turn is left out", async () => {
  for (const [provider, typed] of [
    ["antigravity", ["--login", "-worker", "--help", "--verbose"]],
    ["kiro", ["--login", "--auth-method", "browser", "--authMethod=browser", "--verbose"]],
  ] as const)
    await withTool(
      provider,
      async (tool) => {
        assert.equal(await tool.run("two"), "completed", provider);
        const given = await tool.lastArgs();
        assert.equal(given.at(-1), "--verbose", provider);
        const ends = given.filter(
          (arg) => /^--?(?:login|worker|help|authMethod)/u.test(arg) || arg.includes("browser"),
        );
        assert.deepEqual(ends, [], provider);
        if (provider === "kiro") assert.ok(given.includes("--auth-method=cli"));
      },
      { typed: args(...typed) },
    );
});

void test("a typed model or level decides over the one picked in ApplyCalm", async () => {
  await withTool(
    "claude",
    async (tool) => {
      // The stand-in offers no such level, so ApplyCalm's own pick would end the turn.
      assert.equal(await tool.runAt("opus", "sample"), "completed");
      const given = (await tool.lastArgs()).join(" ");
      assert.ok(given.endsWith("--model opus --effort max"), given);
      assert.ok(!given.includes("--effort sample"));
    },
    { typed: args("--model", "opus", "--effort", "max") },
  );
  await withTool(
    "grok",
    async (tool) => {
      assert.equal(await tool.runAt("grok-two", "sample"), "completed");
      const given = (await tool.lastArgs()).join(" ");
      assert.ok(given.endsWith("-m grok-one --effort low"), given);
      assert.ok(!given.includes("grok-two"));
    },
    { typed: args("-m", "grok-one", "--effort", "low") },
  );
  for (const provider of ["antigravity", "kiro"] as const)
    await withTool(
      provider,
      async (tool) => {
        assert.equal(await tool.run("two"), "completed");
        const typed = await tool.lastArgs();
        const at = typed.indexOf("--model");
        assert.ok(at >= 0, provider);
        assert.equal(typed[at + 1], "one", provider);
        assert.ok(!(await tool.kept("asked")).includes('"configId":"model"'), provider);
      },
      { typed: args("--model", "one") },
    );
});

void test("typed permissions free Grok of the tools the lockdown refuses it", async () => {
  await withTool(
    "grok",
    async (tool) => {
      assert.equal(await tool.run("grok-one"), "completed");
      const given = await tool.lastArgs();
      for (const lock of ["--deny", "--tools", "dontAsk", "--disable-web-search"])
        assert.ok(!given.includes(lock), lock);
      // ApplyCalm's own tools stay allowed, and what the person left alone stays locked.
      assert.ok(given.includes("MCPTool(applycalm__*)"));
      assert.ok(given.includes("--no-subagents"));
    },
    { typed: args("--always-approve") },
  );
  await withTool(
    "grok",
    async (tool) => {
      assert.equal(await tool.run("grok-one"), "completed");
      assert.match(await tool.kept("env"), /"GROK_AUTH_PATH":"\/sample\/grok\/auth\.json"/);
      assert.ok((await tool.lastArgs()).includes("--deny"));
    },
    { typed: { args: [], variables: { GROK_HOME: "/sample/grok" } } },
  );
});

void test("Antigravity and Kiro go on past a tool of their own once something is typed", async () => {
  for (const provider of ["antigravity", "kiro"] as const)
    await withTool(
      provider,
      async (tool) => {
        tool.stray();
        assert.equal(await tool.run("two"), "completed", provider);
        assert.deepEqual(tool.said, ["Reading", "Filled"], provider);
      },
      { typed: { args: [], variables: { SAMPLE: "1" } } },
    );
});

void test("another agent of Antigravity or Kiro gets ApplyCalm's instructions with the task", async () => {
  await withTool(
    "antigravity",
    async (tool) => {
      assert.equal(await tool.run("two"), "completed");
      const given = await tool.lastArgs();
      assert.equal(given.filter((arg) => arg === "--agent").length, 1);
      assert.match(await tool.kept("asked"), /Only fill the form\.[^\n]*Fill it/);
      assert.match(await tool.kept("run/gemini/antigravity-cli/settings.json"), /"deny":\[\]/);
    },
    { typed: args("--agent", "mine") },
  );
  await withTool(
    "kiro",
    async (tool) => {
      assert.equal(await tool.run("two"), "completed");
      assert.ok(!(await tool.lastArgs()).includes("--agent-engine=v3"));
      const asked = await tool.kept("asked");
      assert.ok(!asked.includes("modeId") && !asked.includes('"configId":"mode"'), asked);
      assert.match(asked, /Only fill the form\.[^\n]*Fill it/);
    },
    { typed: args("--agent-engine=v2") },
  );
});

void test("the list of models is asked for with what the person typed", async () => {
  await withTool(
    "claude",
    async (tool) => {
      await tool.models();
      const given = await tool.lastArgs();
      assert.equal(given.at(-1), "--bare");
      assert.ok(given.includes("--mcp-config"));
    },
    { typed: args("--bare") },
  );
  for (const provider of ["antigravity", "kiro"] as const)
    await withTool(
      provider,
      async (tool) => {
        await tool.models();
        assert.equal((await tool.lastArgs()).at(-1), "--sample");
        const env = await tool.kept("env");
        assert.ok(env.includes('"SAMPLE":"1"'));
        assert.ok(!env.includes("OPENAI_API_KEY"));
      },
      { typed: { args: ["--sample"], variables: { SAMPLE: "1" } } },
    );
});
