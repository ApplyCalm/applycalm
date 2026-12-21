// The notes of the forms the guard held, when one is not kept and while a job is read between
// them (Next 347), on a real workspace file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { atWork, form, heldNote, lines, readOf, SITE } from "./held-setup.ts";

void test("an end whose note is not kept is reported once, and its form waits to end until a read keeps the note", async () => {
  const lined = await lines((id) => id);
  const { application, held, told, refusing, failures, untilTold } = lined;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.writes = 2;
  held.watch.ended(form("4f0c"), "sent");
  // The page is told once, so its card offers no Send it, and each read tries the end again first.
  assert.deepEqual(await readOf(lined), [[], ["4f0c"], [heldNote("4f0c")]]);
  assert.deepEqual([failures, told], [["Error: The disk is full"], [application, application]]);
  const ended4f0c = { kind: "heldEnded", form: "4f0c", sent: true };
  assert.deepEqual(await readOf(lined), [[], [], [heldNote("4f0c"), ended4f0c]]);
  assert.equal(told.length, 3);
});

void test("a newer form whose note is not kept shows no card, and the next form on its tab replaces it once both are kept", async () => {
  const lined = await lines((id) => id);
  const { application, held, refusing, failures, untilTold } = lined;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.writes = 2;
  held.watch.held(form("9a1b"), "4f0c");
  // The tab holds the newer form while the one it replaced waits to end, as the notes say.
  assert.deepEqual(await readOf(lined), [[], ["4f0c"], [heldNote("4f0c")]]);
  assert.deepEqual(failures, ["Error: The disk is full"]);
  assert.deepEqual(held.formsOf(application), new Set(["9a1b"]));
  held.watch.held(form("c3d4"), "9a1b");
  assert.deepEqual(await readOf(lined), [["c3d4"], [], [heldNote("c3d4")]]);
});

void test("a note that is never kept holds up the later notes of its own application only", async () => {
  const shows: { on?: number } = {};
  const lined = await lines((id) => shows.on ?? id);
  const { workspace, held, failures } = lined;
  // An application with no run has none to note a form on, so its note fails each time.
  shows.on = await atWork(workspace, "Orchard Lane", false);
  held.watch.held(form("4f0c"), undefined);
  delete shows.on;
  held.watch.held({ id: "9a1b", tab: 4, site: SITE }, undefined);
  assert.deepEqual(await readOf(lined), [["9a1b"], [], [heldNote("9a1b")]]);
  assert.equal(failures.length, 1);
});

void test("a read between the notes finds no note written while it reads", async () => {
  const { held, during, untilTold, notes } = await lines((id) => id);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const reading = { now: false, duringWrite: [] as boolean[] };
  during.write = () => reading.duringWrite.push(reading.now);
  const read = held.betweenNotes(async () => {
    reading.now = true;
    const first = await notes();
    // The form ends as the job is read, so its note waits for the read.
    held.watch.ended(form("4f0c"), "sent");
    const seen = [first, await notes()];
    reading.now = false;
    return seen;
  });
  const held4f0c = [heldNote("4f0c")];
  assert.deepEqual(await read, [held4f0c, held4f0c]);
  await untilTold(2);
  assert.deepEqual(reading.duringWrite, [false]);
});
