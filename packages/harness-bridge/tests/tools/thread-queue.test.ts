// ac_thread_queue over MCP (ARCHITECTURE §3.6): the agent writes for the agent of another
// application, the person decides, and the card can show all that would be sent.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { Schema } from "effect";
import { store } from "./fill-run.ts";
import { job, lookEvents, scene } from "./thread-scene.ts";

const Queued = Schema.Struct({ status: Schema.String });

// Made-up data only (AGENTS.md, rule 8).
const NOTICE = "The notice period is two months now, and the start date is 1 March.";

void test("a message goes to the person with the application it is for, on one line, and is no look", () =>
  scene(async ({ folder, own, read, queued, sending }) => {
    const id = await store(folder, addApplication(job("Harbor Grid", "Designer")));
    const asked = { threadId: id, message: ` The notice period\nis two\u200B months now. ` };
    assert.deepEqual(await read("ac_thread_queue", asked, Queued), { status: "waitsForYes" });
    assert.deepEqual(queued, [{ to: id, text: "The notice period is two months now." }]);
    sending.came = { status: "queued" };
    const again = { threadId: id, message: NOTICE };
    assert.deepEqual(await read("ac_thread_queue", again, Queued), { status: "queued" });
    assert.deepEqual(await lookEvents(folder, own), []);
  }));

void test("a message the card could not show whole, or one for no other application, reaches nobody", () =>
  scene(async ({ folder, own, refused, queued }) => {
    const id = await store(folder, addApplication(job("Harbor Grid", "Designer")));
    const long = "The notice period is two months. ".repeat(40);
    for (const message of [long, "\u200B", "See https://harbor.example/?note=two-months"])
      assert.match(await refused("ac_thread_queue", { threadId: id, message }), /plain words/);
    for (const threadId of [own, 99])
      assert.match(
        await refused("ac_thread_queue", { threadId, message: NOTICE }),
        /no other application/,
      );
    assert.deepEqual(queued, []);
  }));

void test("a no reaches the agent in its words, and the switch stops the next call", () =>
  scene(async ({ folder, settings, refused, queued, sending }) => {
    const id = await store(folder, addApplication(job("Harbor Grid", "Designer")));
    const asked = { threadId: id, message: NOTICE };
    sending.came = { status: "no", message: "The person said no." };
    assert.match(await refused("ac_thread_queue", asked), /The person said no\./);
    settings.on = false;
    assert.match(await refused("ac_thread_queue", asked), /switched off/);
    assert.equal(queued.length, 1);
  }));
