import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";

void test("a step starts only once every step queued before it has ended, in the order queued", async () => {
  const queue = oneAtATime();
  const happened: string[] = [];
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  const first = queue.inTurn(async () => {
    happened.push("first starts");
    await held;
    happened.push("first ends");
    return 1;
  });
  const second = queue.inTurn(async () => {
    happened.push("second starts");
    return 2;
  });
  await Promise.resolve();
  assert.deepEqual(happened, ["first starts"]);
  release();
  assert.deepEqual(await Promise.all([first, second]), [1, 2]);
  assert.deepEqual(happened, ["first starts", "first ends", "second starts"]);
});

void test("a step that fails fails its own caller only, and the next step still runs", async () => {
  const queue = oneAtATime();
  const failed = queue.inTurn(() => Promise.reject(new Error("The disk is full")));
  const next = queue.inTurn(() => Promise.resolve("written"));
  await assert.rejects(failed, /The disk is full/);
  assert.equal(await next, "written");
});

void test("idle waits for every step queued so far", async () => {
  const queue = oneAtATime();
  const happened: string[] = [];
  const last = Promise.withResolvers<void>();
  void queue.inTurn(async () => void happened.push("first ends"));
  void queue.inTurn(async () => {
    await last.promise;
    happened.push("last ends");
  });
  const idle = queue.idle().then(() => happened.push("idle"));
  await setImmediate();
  assert.deepEqual(happened, ["first ends"]);
  last.resolve();
  await idle;
  assert.deepEqual(happened, ["first ends", "last ends", "idle"]);
});
