// What a delete does with the files the app still writes for the application (T3_FEATURES §2).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFileWriters } from "../../src/main/file-writers.ts";

void test("a delete stops what is coming and waits for what is being written", async () => {
  const writers = createFileWriters();
  const steps: string[] = [];
  const written = Promise.withResolvers<void>();
  const writing = writers.write(1, async () => {
    await written.promise;
    steps.push("written");
  });
  writers.coming(1, () => steps.push("stopped"));
  writers.coming(2, () => steps.push("stopped another's"));
  const came = writers.coming(1, () => steps.push("stopped one that ended"));
  came();
  const erased = writers.erase(1, async () => {
    steps.push("erased");
  });
  assert.deepEqual(steps, ["stopped"]);
  written.resolve();
  await Promise.all([writing, erased]);
  assert.deepEqual(steps, ["stopped", "written", "erased"]);
});

void test("nothing is written for a deleted application, and another's still is", async () => {
  const writers = createFileWriters();
  const written: number[] = [];
  const write = (application: number) =>
    writers.write(application, async () => {
      written.push(application);
    });
  const erasing = writers.erase(1, async () => write(1));
  await write(1);
  await erasing;
  await Promise.all([write(1), write(2)]);
  assert.deepEqual(written, [2]);
  assert.deepEqual([writers.refuses(1), writers.refuses(2)], [true, false]);
});

void test("a delete that fails lets the application have files again", async () => {
  const writers = createFileWriters();
  const refused = new Error("The disk refused.");
  await assert.rejects(
    writers.erase(1, () => Promise.reject(refused)),
    refused,
  );
  const written: number[] = [];
  await writers.write(1, async () => {
    written.push(1);
  });
  assert.deepEqual(written, [1]);
});

void test("a write that fails fails its own caller, and the delete goes on", async () => {
  const writers = createFileWriters();
  const failed = new Error("No room.");
  const writing = assert.rejects(
    writers.write(1, () => Promise.reject(failed)),
    failed,
  );
  let erased = false;
  await writers.erase(1, async () => {
    erased = true;
  });
  await writing;
  assert.equal(erased, true);
});

void test("a write that waits for a delete runs once it failed, and not once it is done", async () => {
  const writers = createFileWriters();
  const written: string[] = [];
  const write = (name: string) =>
    writers.writeOnceSure(1, async () => {
      written.push(name);
    });
  const failing = Promise.withResolvers<void>();
  const failed = assert.rejects(writers.erase(1, () => failing.promise));
  const first = write("first");
  failing.reject(new Error("The disk refused."));
  await Promise.all([failed, first]);
  assert.deepEqual(written, ["first"]);
  const going = Promise.withResolvers<void>();
  const erased = writers.erase(1, () => going.promise);
  const second = write("second");
  going.resolve();
  await Promise.all([erased, second, write("third")]);
  assert.deepEqual(written, ["first"]);
});
