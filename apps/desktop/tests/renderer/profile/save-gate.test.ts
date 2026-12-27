import assert from "node:assert/strict";
import { test } from "node:test";
import { saveGate } from "../../../src/renderer/profile/save-gate.ts";

void test("a second save while the first runs is not made", async () => {
  const gate = saveGate();
  assert.equal(gate.open(), true);
  const { promise, resolve } = Promise.withResolvers<void>();
  let saves = 0;
  const first = gate.run(() => {
    saves += 1;
    return promise;
  });
  assert.equal(gate.open(), false);
  await gate.run(() => {
    saves += 1;
    return Promise.resolve();
  });
  resolve();
  await first;
  assert.equal(saves, 1);
});

void test("a save that worked keeps the gate shut, so a later Submit saves nothing", async () => {
  const gate = saveGate();
  let saves = 0;
  const save = () => {
    saves += 1;
    return Promise.resolve();
  };
  await gate.run(save);
  assert.equal(gate.open(), false);
  await gate.run(save);
  await gate.run(() => {
    saves += 1;
    return Promise.reject(new Error("The disk is full"));
  });
  assert.equal(saves, 1);
  assert.equal(gate.open(), false);
});

void test("a save that failed opens the gate again, so the person can press Save once more", async () => {
  const gate = saveGate();
  await assert.rejects(
    gate.run(() => Promise.reject(new Error("The disk is full"))),
    /The disk is full/,
  );
  assert.equal(gate.open(), true);
  let saves = 0;
  await gate.run(() => {
    saves += 1;
    return Promise.resolve();
  });
  assert.equal(saves, 1);
});

void test("a save that leaves the person a choice opens the gate again", async () => {
  const gate = saveGate();
  await gate.run(() => Promise.resolve("stays"));
  assert.equal(gate.open(), true);
});
