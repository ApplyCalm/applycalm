import assert from "node:assert/strict";
import { test } from "node:test";
import { saveGate } from "../../../src/renderer/profile/save-gate.ts";

void test("a Submit while the first save runs finds the gate shut", async () => {
  const gate = saveGate();
  assert.equal(gate.open(), true);
  const { promise, resolve } = Promise.withResolvers<void>();
  const saving = gate.run(() => promise);
  assert.equal(gate.open(), false);
  resolve();
  await saving;
});

void test("a save that worked keeps the gate shut until the form leaves the screen", async () => {
  const gate = saveGate();
  await gate.run(() => Promise.resolve());
  assert.equal(gate.open(), false);
});

void test("a save that failed opens the gate again, so the person can press Save once more", async () => {
  const gate = saveGate();
  await assert.rejects(
    gate.run(() => Promise.reject(new Error("The disk is full"))),
    /The disk is full/,
  );
  assert.equal(gate.open(), true);
});
