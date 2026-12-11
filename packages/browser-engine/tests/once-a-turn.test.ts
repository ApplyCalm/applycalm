// A change the tab tells once a turn of the main loop, as a page's titles (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { setImmediate as nextTurn } from "node:timers/promises";
import { test } from "node:test";
import { onceATurn } from "../src/once-a-turn.ts";

void test("asked for many times in one turn, it runs once in the next turn", async () => {
  const told: number[] = [];
  let title = 0;
  const tell = onceATurn(() => told.push(title));
  title = 1;
  tell();
  title = 2;
  tell();
  title = 3;
  tell();
  assert.deepEqual(told, []);
  await nextTurn();
  assert.deepEqual(told, [3]);
});

void test("asked for again in a later turn, it runs again", async () => {
  let runs = 0;
  const tell = onceATurn(() => {
    runs += 1;
  });
  tell();
  await nextTurn();
  tell();
  tell();
  await nextTurn();
  assert.equal(runs, 2);
});
