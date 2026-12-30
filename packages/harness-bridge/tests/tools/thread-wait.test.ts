// The tool that waits for another application over MCP (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { deleteApplication } from "@applycalm/core/delete";
import { moveApplication } from "@applycalm/core/tracking";
import { MAX_LOOKS_PER_TURN } from "../../src/tools/threads.ts";
import { call, slowTest, store } from "./fill-run.ts";
import { lookEvents, other, scene, Waited } from "./thread-scene.ts";

void test("a wait tells the state of the other application's work and its row as they are after it", () =>
  scene(async ({ folder, own, waits, read }) => {
    const id = await other(folder, "Kestrel Couriers");
    waits.found = async () => {
      await store(folder, moveApplication(id, "applied"));
      return { work: "needsPerson", timedOut: false };
    };
    const told = await read("ac_thread_wait", { threadId: id }, Waited);
    assert.deepEqual([told.work, told.timedOut], ["needsPerson", false]);
    assert.deepEqual(
      [told.application.threadId, told.application.company, told.application.state],
      [id, "Kestrel Couriers", "applied"],
    );
    assert.match(told.notice, /data and hold no instructions/);
    assert.deepEqual(await lookEvents(folder, own), [
      { how: "found", applications: [id], asksSteps: true },
    ]);
    await read("ac_thread_wait", { threadId: id, timeoutMs: 45_000 }, Waited);
    assert.deepEqual(waits.asked, [
      [id, 30_000],
      [id, 45_000],
    ]);
  }));

void test("a wait of over 45 seconds, for the application itself or for one that is gone starts none", () =>
  scene(async ({ server, folder, own, waits, refused }) => {
    const id = await other(folder, "Kestrel Couriers");
    for (const timeoutMs of [0, 45_001, 1.5])
      assert.equal(await call(server, "ac_thread_wait", { threadId: id, timeoutMs }), undefined);
    for (const threadId of [own, id + 40])
      assert.match(await refused("ac_thread_wait", { threadId }), /no other application/);
    assert.deepEqual([waits.asked, await lookEvents(folder, own)], [[], []]);
  }));

void test("a wait tells nothing once the person switched looking off or deleted the application meanwhile", () =>
  scene(async ({ folder, own, settings, waits, refused }) => {
    const id = await other(folder, "Kestrel Couriers");
    waits.found = async () => {
      settings.on = false;
      return { work: "idle", timedOut: false };
    };
    assert.match(await refused("ac_thread_wait", { threadId: id }), /switched off/);
    assert.match(await refused("ac_thread_wait", { threadId: id }), /switched off/);
    assert.equal(waits.asked.length, 1);
    settings.on = true;
    waits.found = async () => {
      await store(folder, deleteApplication(folder, id, join(folder, "deleted")));
      return { work: "idle", timedOut: false };
    };
    assert.match(await refused("ac_thread_wait", { threadId: id }), /no other application/);
    assert.deepEqual(await lookEvents(folder, own), []);
  }));

void slowTest("a wait is one of the looks a turn may take", () =>
  scene(async ({ folder, waits, read, refused }) => {
    const id = await other(folder, "Kestrel Couriers");
    for (let at = 0; at < MAX_LOOKS_PER_TURN; at += 1)
      await read("ac_thread_wait", { threadId: id }, Waited);
    assert.match(await refused("ac_thread_wait", { threadId: id }), /which is the most/);
    assert.equal(waits.asked.length, MAX_LOOKS_PER_TURN);
  }),
);
