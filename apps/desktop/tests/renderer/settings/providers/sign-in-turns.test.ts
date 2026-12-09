// A press on a sign-in's page answers through its own IPC reply, so it can answer after that
// sign-in ended, or after the person pressed again. Only the latest press, on its sign-in, answers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { signInTurns } from "../../../../src/renderer/settings/providers/sign-in-turns.ts";

void test("a press answers on the row of the sign-in it was made in, while that sign-in runs", () => {
  const turns = signInTurns();
  turns.begin("work");
  const heard = turns.press();
  assert.equal(turns.running(), "work");
  assert.equal(heard(), "work");
});

void test("a press made in a sign-in that ended says nothing on a newer sign-in to that row", () => {
  const turns = signInTurns();
  const older = turns.begin("codex");
  const heard = turns.press();
  assert.equal(older.end(), true);
  turns.begin("codex");
  assert.equal(heard(), undefined);
});

void test("of two presses on one sign-in, only the later one answers", () => {
  const turns = signInTurns();
  turns.begin("codex");
  const first = turns.press();
  const second = turns.press();
  assert.equal(second(), "codex");
  assert.equal(first(), undefined);
});

void test("an older sign-in that ends after a newer one began leaves the newer one running", () => {
  const turns = signInTurns();
  const older = turns.begin("codex");
  const newer = turns.begin("work");
  assert.equal(older.end(), false);
  assert.equal(turns.running(), "work");
  assert.equal(newer.end(), true);
  assert.equal(turns.running(), undefined);
});

void test("a press with no sign-in running answers nowhere", () => {
  const turns = signInTurns();
  assert.equal(turns.press()(), undefined);
});
