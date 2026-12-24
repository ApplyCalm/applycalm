// The messages the command line tool hands over while the app still starts (ARCHITECTURE §9).
import assert from "node:assert/strict";
import { test } from "node:test";
import { handoverKeeper, MOST_KEPT } from "../../../src/main/command/handover.ts";
import type { Handover } from "../../../src/main/command/words.ts";

const saying = (text: string): Handover => ({ command: "send", application: "1", text });

void test("messages from before the app serves them are taken then, in their order", () => {
  const keeper = handoverKeeper();
  const taken: string[] = [];
  keeper.came(saying("first"));
  keeper.came(saying("second"));
  keeper.serve(({ text }) => void taken.push(text));
  assert.deepEqual(taken, ["first", "second"]);
  keeper.came(saying("third"));
  assert.deepEqual(taken, ["first", "second", "third"]);
});

void test("only so many messages are kept, the first ones", () => {
  const keeper = handoverKeeper();
  const sent = Array.from({ length: MOST_KEPT + 5 }, (_, at) => String(at));
  for (const text of sent) keeper.came(saying(text));
  const taken: string[] = [];
  keeper.serve(({ text }) => void taken.push(text));
  assert.deepEqual(taken, sent.slice(0, MOST_KEPT));
});
