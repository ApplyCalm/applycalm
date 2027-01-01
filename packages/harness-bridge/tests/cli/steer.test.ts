// The person's words sent into a turn at work, on stand-ins for the tools that take them. A tool
// counts as having told its agent only when it shows so, since the words otherwise wait for a turn.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { withTool } from "./tool.ts";

const WORDS = "I can start in March.";

void test("Claude Code reads the words in the turn at work, and a reply they cut off does not end it", async () => {
  for (const scenario of ["steer", "steer-cut"])
    await withTool("claude", async (tool) => {
      const { end, at } = await tool.steer(scenario, WORDS);
      assert.equal(end, "completed", scenario);
      assert.equal(typeof at, "number", scenario);
      const [task, words = ""] = (await tool.kept("input")).split("\n");
      assert.match(task ?? "", /ApplyCalm task:/);
      assert.match(words, /"text":"I can start in March\."/);
      assert.match(words, /"priority":"next"/);
    });
});

void test("a turn starts once, however often Claude Code lists its tools, and each list is checked", async () => {
  await withTool("claude", async (tool) => {
    const { end, at } = await tool.steer("steer-again", WORDS);
    assert.deepEqual([end, typeof at, tool.starts()], ["completed", "number", 1]);
  });
  await withTool("claude", async (tool) => {
    const { end, at } = await tool.steer("steer-unlocked", WORDS);
    assert.deepEqual([end, at, tool.starts()], ["lockdown", undefined, 1]);
  });
});

// The stand-in waits for more once it was cut off, so a turn that waits too never ends.
void test(
  "a reply cut off ends the turn unless words still wait for Claude Code to read them",
  { timeout: 20_000 },
  async () => {
    for (const [scenario, told] of [
      ["steer-read-cut", true],
      ["steer-cut-dropped", false],
    ] as const)
      await withTool("claude", async (tool) => {
        const { end, at } = await tool.steer(scenario, WORDS);
        assert.deepEqual([end, at !== undefined], ["prompt", told], scenario);
      });
  },
);

void test("words Claude Code refuses, or has not read as its turn ends, are not told", async () => {
  for (const scenario of ["steer-refused", "steer-unread"])
    await withTool("claude", async (tool) => {
      const { end, taken, at } = await tool.steer(scenario, WORDS);
      assert.deepEqual([end, taken, at], ["completed", true, undefined], scenario);
    });
});

void test("Antigravity reads the words as a prompt of the same turn, which goes on until it did", () =>
  withTool("antigravity", async (tool) => {
    const { end, at } = await tool.steer("two", WORDS, "read 1.5.0");
    assert.equal(end, "completed");
    assert.equal(typeof at, "number");
    assert.deepEqual(tool.said, ["Working", "Read"]);
    const asked = (await tool.kept("asked")).split("\n");
    const read = Schema.decodeUnknownSync(
      Schema.fromJsonString(
        Schema.Struct({
          method: Schema.Literal("session/prompt"),
          params: Schema.Struct({ sessionId: Schema.String, prompt: Schema.Array(Schema.Unknown) }),
        }),
      ),
    );
    const prompts = asked
      .filter((line) => line.includes('"session/prompt"'))
      .map((line) => read(line).params);
    assert.equal(prompts.length, 2);
    const [first, second] = prompts;
    assert.ok(first && second);
    assert.equal(second.sessionId, first.sessionId);
    assert.deepEqual(second.prompt, [{ type: "text", text: WORDS }]);
  }));

// Antigravity takes prompts in any order, so no reply says which words it has.
void test("words count as told only once Antigravity ended their own prompt", async () => {
  for (const scenario of ["read-then-lost", "lost"])
    await withTool("antigravity", async (tool) => {
      const { end, at } = await tool.steer("two", WORDS, `${scenario} 1.5.0`);
      assert.deepEqual([end, at], ["prompt", undefined], scenario);
    });
  await withTool("antigravity", async (tool) => {
    const both = [WORDS, "Keep the letter short."];
    const { end, at, later } = await tool.steer("two", both, "one-of-two 1.5.0");
    assert.deepEqual([end, typeof at, later], ["completed", "number", undefined]);
  });
});

void test("the reply to the task itself is no reading of words Antigravity cancels after it", () =>
  withTool("antigravity", async (tool) => {
    const { end, taken, at } = await tool.steer("two", WORDS, "cancelled-late 1.5.0");
    assert.deepEqual([end, taken, at], ["completed", true, undefined]);
  }));

void test("words Antigravity cancels are not told, and one before 1.5 takes none", async () => {
  await withTool("antigravity", async (tool) => {
    const { end, taken, at } = await tool.steer("two", WORDS, "cancelled 1.12.3");
    assert.deepEqual([end, taken, at], ["completed", true, undefined]);
  });
  await withTool("antigravity", async (tool) =>
    assert.equal((await tool.steer("two", WORDS)).taken, false),
  );
});

void test("Kiro reads the words by its own request, whichever of its two answers comes first", async () => {
  // "late" answers the request once the turn's own prompt has ended.
  for (const scenario of ["read", "early", "late"])
    await withTool("kiro", async (tool) => {
      const { end, at } = await tool.steer("two", WORDS, scenario);
      assert.equal(end, "completed", scenario);
      assert.equal(typeof at, "number", scenario);
      // The note Kiro's agent leaves for Kiro's own screen is no answer to the person.
      assert.deepEqual(tool.said, ["Working", "Done"], scenario);
      assert.match(
        await tool.kept("asked"),
        /"_session\/steer","params":\{"sessionId":"s","message":"I can start in March\."\}/,
      );
    });
});

void test("words Kiro refuses, never answers for or only queued as its turn ends are not told", async () => {
  for (const scenario of ["refused", "silent", "unread"])
    await withTool("kiro", async (tool) => {
      const { end, taken, at } = await tool.steer("two", WORDS, scenario);
      assert.deepEqual([end, taken, at], ["completed", true, undefined], scenario);
    });
});

void test("Grok Build takes no words while it works", () =>
  withTool("grok", async (tool) => {
    const { end, taken } = await tool.steer("grok-one", WORDS);
    assert.deepEqual([end, taken], ["completed", false]);
  }));
