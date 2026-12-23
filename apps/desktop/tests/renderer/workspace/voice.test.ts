import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { shortened, voiceOn } from "../../../src/renderer/workspace/voice.ts";

function listen(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const said: string[] = [];
  return {
    said,
    voice: voiceOn((text) => said.push(text)),
    wait: (ms: number) => t.mock.timers.tick(ms),
  };
}

void test("two texts at once are both said, the second once the first was noticed", (t) => {
  const { said, voice, wait } = listen(t);
  voice.say("Question waiting");
  voice.say("Site to confirm");
  voice.say("The agent is done");
  assert.deepEqual(said, ["Question waiting"]);
  wait(2000);
  assert.deepEqual(said, ["Question waiting", "Site to confirm The agent is done"]);
});

void test("steps wait until the words before them are read, and only the newest is said", (t) => {
  const { said, voice, wait } = listen(t);
  const long = "a".repeat(100);
  voice.say(long);
  voice.step("Opened the form");
  voice.step("Filled the form");
  wait(4999);
  assert.deepEqual(said, [long]);
  wait(1);
  assert.deepEqual(said, [long, "Filled the form"]);
});

void test("words that come while a step waits take its place", (t) => {
  const { said, voice, wait } = listen(t);
  voice.say("The agent is working");
  voice.step("Opened the form");
  voice.say("The agent is done");
  wait(10_000);
  assert.deepEqual(said, ["The agent is working", "The agent is done"]);
});

// The council found a helper's end dropped the main agent's step that still waited (2026-12-23).
void test("words said besides the steps come after the step that waits, and drop none", (t) => {
  const { said, voice, wait } = listen(t);
  const long = "a".repeat(100);
  voice.say(long);
  voice.step("Opened the form");
  voice.also("A helper finished.");
  voice.step("Filled the form");
  wait(2000);
  assert.deepEqual(said, [long, "Opened the form. A helper finished."]);
  wait(10_000);
  assert.deepEqual(said, [long, "Opened the form. A helper finished.", "Filled the form"]);
});

void test("words said besides the steps go at once when nothing waits", (t) => {
  const { said, voice } = listen(t);
  voice.also("A helper finished.");
  assert.deepEqual(said, ["A helper finished."]);
});

void test("the same words said twice are two texts, and the region empties after them", (t) => {
  const { said, voice, wait } = listen(t);
  voice.say("Done");
  wait(3000);
  voice.say("Done");
  assert.equal(said.length, 2);
  assert.notEqual(said[0], said[1]);
  assert.equal(said[1]?.trim(), "Done");
  wait(20_000);
  assert.equal(said.at(-1), "");
});

void test("a stopped voice says nothing more", (t) => {
  const { said, voice, wait } = listen(t);
  voice.say("One");
  voice.say("Two");
  voice.stop();
  wait(60_000);
  assert.deepEqual(said, ["One"]);
});

void test("a long text is cut after a whole word, and one that fits is left as it is", () => {
  assert.equal(shortened("word ".repeat(59)), undefined);
  assert.equal(shortened("a".repeat(300)), undefined);
  const cut = shortened("word ".repeat(80));
  assert.equal(cut, "word ".repeat(60).trim());
  // Words with no space between them are cut between two letters a person reads.
  assert.equal(shortened("e\u0301".repeat(200)), "e\u0301".repeat(150));
  assert.equal(shortened(`${"a".repeat(299)}\u{1F469}\u200D\u{1F4BB}`), "a".repeat(299));
});
