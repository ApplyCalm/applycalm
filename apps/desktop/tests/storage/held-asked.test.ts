// Send it asked by a phone (ARCHITECTURE §8), which may send a form of the tab it holds alone. Whether
// it holds the tab is asked again as the form is about to go, on a real workspace file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { form, heldNote, lines } from "./held-setup.ts";

/** One form held in tab 3, whose line shows. */
async function oneHeld() {
  const lined = await lines((id) => id);
  lined.held.watch.held(form("4f0c"), undefined);
  await lined.untilTold(1);
  return lined;
}

void test("a phone that does not hold the form's tab sends nothing, and nothing is noted", async () => {
  const { application, held, notes, sentBy } = await oneHeld();
  const asked: number[] = [];
  const holds = (tab: number) => {
    asked.push(tab);
    return false;
  };
  assert.equal(await held.send(application, "4f0c", holds), false);
  assert.deepEqual([asked, sentBy], [[3], []]);
  assert.deepEqual(await notes(), [heldNote("4f0c")]);
});

void test("a phone that loses the tab while its press is noted sends nothing, and the note goes", async () => {
  const { application, during, held, notes } = await oneHeld();
  let mine = true;
  during.write = () => {
    mine = false;
  };
  assert.equal(await held.send(application, "4f0c", () => mine), false);
  assert.deepEqual(await notes(), [heldNote("4f0c")]);
  assert.deepEqual(held.open(application), ["4f0c"]);
});

void test("the tab of a form is known while it is held", async () => {
  const { held, untilTold } = await oneHeld();
  assert.deepEqual([held.tabOf("4f0c"), held.tabOf("9a1b")], [3, undefined]);
  held.watch.ended(form("4f0c"), "unsent");
  await untilTold(2);
  assert.equal(held.tabOf("4f0c"), undefined);
});
