// The reasoning level each command line tool lists for a model, and the one a turn runs at.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Result } from "effect";
import { withTool } from "./tool.ts";

const listed = [
  ["claude", { "claude/opus": ["low", "high", "max"], "claude/haiku": [] }],
  ["antigravity", { "antigravity/one": [], "antigravity/two": ["low", "medium", "high"] }],
  ["grok", { "grok/grok-one": ["high", "low"], "grok/grok-two": [] }],
  ["kiro", { "kiro/one": [], "kiro/two": ["low", "medium", "high"] }],
] as const;

void test("each tool lists its models in order with the levels each takes", async () => {
  await Promise.all(
    listed.map(([provider, levels]) =>
      withTool(provider, async (tool) => {
        const models = await tool.models();
        assert.ok(Result.isSuccess(models), provider);
        const read = models.success.map(({ id, reasoningEfforts }) => [id, reasoningEfforts]);
        assert.deepEqual(read, Object.entries(levels), provider);
      }),
    ),
  );
});

void test("a Grok Build that names no levels still lists its models, with nothing said of a level", () =>
  withTool("grok", async (tool) => {
    tool.plant("old-grok");
    const models = await tool.models();
    assert.ok(Result.isSuccess(models));
    assert.deepEqual(models.success, [
      { id: "grok/grok-one", name: "grok-one" },
      { id: "grok/grok-two", name: "grok-two" },
    ]);
    assert.equal(await tool.runAt("grok-one", "low"), "effort");
  }));

void test("Grok Build lists its models when its levels could not be read", () =>
  withTool("grok", async (tool) => {
    tool.plant("goes-away");
    const models = await tool.models();
    assert.ok(Result.isSuccess(models));
    assert.deepEqual(
      models.success.map(({ reasoningEfforts }) => reasoningEfforts),
      [undefined, undefined],
    );
  }));

void test("a model the tool did not switch to does not get the levels of the one in use", () =>
  withTool("antigravity", async (tool) => {
    tool.plant("keeps-model");
    const models = await tool.models();
    assert.ok(Result.isSuccess(models));
    const read = models.success.map(({ id, reasoningEfforts }) => [id, reasoningEfforts]);
    assert.deepEqual(read, [
      ["antigravity/one", []],
      ["antigravity/two", undefined],
    ]);
  }));

/** The words after the tool's name on the command line that ran the turn, without the run's folder. */
const commandOf = (calls: string, cwd: string): string[] =>
  JSON.parse(calls.replaceAll(cwd, "<run>").trim().split("\n").at(-1) ?? "[]").slice(1);

void test("a level is two words on a locked command line that is otherwise the same", async () => {
  for (const [provider, model, flag] of [
    ["claude", "opus", "--effort"],
    ["grok", "grok-one", "--reasoning-effort"],
  ] as const) {
    const plain = await withTool(provider, async (tool) => {
      assert.equal(await tool.run(model), "completed");
      assert.deepEqual(tool.used, [], provider);
      return commandOf(await tool.kept("calls"), tool.cwd);
    });
    assert.ok(!plain.includes(flag), provider);
    await withTool(provider, async (tool) => {
      assert.equal(await tool.runAt(model, "low"), "completed");
      const command = commandOf(await tool.kept("calls"), tool.cwd);
      const at = command.indexOf(flag);
      assert.deepEqual(command.splice(at, 2), [flag, "low"]);
      assert.deepEqual(command, plain, provider);
    });
  }
});

/** What the agent was asked, a line for each request, without the run's folder. */
const askedOf = async (tool: { cwd: string; kept: (name: string) => Promise<string> }) =>
  (await tool.kept("asked")).replaceAll(tool.cwd, "<run>").trim().split("\n");

void test("Antigravity and Kiro take a level as one more option of the same locked session", async () => {
  for (const [provider, configId] of [
    ["antigravity", "thought_level"],
    ["kiro", "effortLevel"],
  ] as const) {
    const plain = await withTool(provider, async (tool) => {
      assert.equal(await tool.run("two"), "completed");
      return { asked: await askedOf(tool), calls: commandOf(await tool.kept("calls"), tool.cwd) };
    });
    await withTool(provider, async (tool) => {
      assert.equal(await tool.runAt("two", "high"), "completed");
      const asked = await askedOf(tool);
      const at = asked.findIndex((line) => line.includes(`"configId":"${configId}"`));
      assert.match(asked.splice(at, 1)[0] ?? "", /"value":"high"/);
      assert.deepEqual(asked, plain.asked, provider);
      assert.deepEqual(commandOf(await tool.kept("calls"), tool.cwd), plain.calls, provider);
    });
  }
});

const unlisted = [
  ["claude", "opus", "medium"],
  ["claude", "haiku", "low"],
  ["claude", "retired", "low"],
  ["antigravity", "two", "max"],
  ["antigravity", "one", "low"],
  ["grok", "grok-one", "medium"],
  ["grok", "grok-two", "low"],
  ["kiro", "two", "max"],
  ["kiro", "one", "low"],
] as const;

void test("no turn starts at a level its model does not list", async () => {
  await Promise.all(
    unlisted.map(([provider, model, effort]) =>
      withTool(provider, async (tool) => {
        assert.equal(await tool.runAt(model, effort), "effort", `${provider}/${model}`);
        assert.equal(tool.starts(), 0);
        assert.deepEqual(tool.said, []);
      }),
    ),
  );
});

void test("no turn starts when the tool kept a level other than the one asked for", () =>
  withTool("antigravity", async (tool) => {
    tool.plant("keeps-thought_level");
    assert.equal(await tool.runAt("two", "high"), "effort");
    assert.equal(tool.starts(), 0);
  }));

void test("a search turn of Claude Code runs at its level too", () =>
  withTool("claude", async (tool) => {
    assert.equal(await tool.search("opus", "max"), "completed");
    assert.match(await tool.kept("calls"), /"--tools","WebSearch"[^\n]*"--effort","max"/);
    assert.equal(await tool.search("opus", "medium"), "effort");
  }));
