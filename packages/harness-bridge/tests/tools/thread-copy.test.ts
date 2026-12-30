// ac_thread_copy over MCP (ARCHITECTURE §3.6): the agent suggests a copy of its own application, or
// the CV of a copy for the original, and the person decides.
import assert from "node:assert/strict";
import { test } from "node:test";
import { endRun } from "@applycalm/core/runs";
import { Schema } from "effect";
import { call, store } from "./fill-run.ts";
import { lookEvents, scene } from "./thread-scene.ts";

const TOOL = "ac_thread_copy";
const Copied = Schema.Struct({ status: Schema.String, threadId: Schema.optionalKey(Schema.Int) });

void test("a suggestion goes to the person, tells which application came of it, and is no look", () =>
  scene(async ({ folder, own, read, copying }) => {
    assert.deepEqual(await read(TOOL, { action: "copy" }, Copied), { status: "waitsForYes" });
    copying.came = { status: "copied", threadId: 7 };
    assert.deepEqual(await read(TOOL, { action: "copy" }, Copied), copying.came);
    copying.came = { status: "inOriginal", threadId: own };
    assert.deepEqual(await read(TOOL, { action: "use_in_original" }, Copied), copying.came);
    assert.deepEqual(copying.asked, ["copy", "copy", "use_in_original"]);
    assert.deepEqual(await lookEvents(folder, own), []);
  }));

void test("a no reaches the agent in its words, and the switch and the turn's end stop the next call", () =>
  scene(async ({ folder, run, settings, refused, copying }) => {
    copying.came = { status: "no", message: "The person said no." };
    assert.match(await refused(TOOL, { action: "copy" }), /The person said no\./);
    settings.on = false;
    assert.match(await refused(TOOL, { action: "copy" }), /switched off/);
    settings.on = true;
    await store(folder, endRun(run, "ended"));
    assert.match(await refused(TOOL, { action: "copy" }), /already ended/);
    assert.equal(copying.asked.length, 1);
  }));

void test("only the two known actions reach the app, and none for another application", () =>
  scene(async ({ server, copying }) => {
    for (const action of ["delete", "", 7, undefined])
      assert.notEqual((await call(server, TOOL, { action }))?.isError, false);
    assert.deepEqual(copying.asked, []);
  }));
