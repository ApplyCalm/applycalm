// Which read of a page is one that takes no press for a moment, and how long the reader waits for
// it. A real page that does so is read in apps/desktop/tests/e2e/settles.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { lostRef, readSettled } from "../src/settled.ts";

const FORM = `- generic [ref=e1]:
  - link "Other jobs" [ref=e2]:
    - /url: /other
  - textbox "Full name" [ref=e3]
  - button "Next" [ref=e4]`;
/** The form while its page takes no press, as Playwright writes it. */
const HELD = FORM.replaceAll(/ \[ref=e[234]\]/g, "");
const before = elementsOf(FORM);

/** Gives each of `trees` in turn, then the last one again, and counts the reads. */
function reading(...trees: readonly string[]) {
  let reads = 0;
  const read = () => {
    reads += 1;
    return Promise.resolve(trees[Math.min(reads, trees.length) - 1] ?? "");
  };
  return { read, reads: () => reads };
}

void test("a control that had a ref and shows with none has lost it", () => {
  assert.equal(lostRef(before, HELD), true);
  assert.equal(lostRef(before, FORM), false);
  // One control that takes no press is enough, as the form of a page whose header still does.
  assert.equal(lostRef(before, FORM.replace(" [ref=e3]", "")), true);
});

void test("a control that is gone, new or never had a ref has lost none", () => {
  assert.equal(lostRef(before, FORM.replace('\n  - button "Next" [ref=e4]', "")), false);
  assert.equal(lostRef(before, `${FORM}\n  - button "Send"`), false);
  // A menu for phones holds the page's links again, and takes no press on a wide window.
  const twice = `${FORM}\n  - link "Other jobs"`;
  assert.equal(lostRef(elementsOf(twice), twice), false);
  // Words and blocks take no act, so one that loses its ref keeps nothing from the agent.
  assert.equal(lostRef(before, FORM.replace("- generic [ref=e1]", "- generic")), false);
});

void test("a first read has lost its refs only when it shows controls and none has one", () => {
  assert.equal(lostRef(undefined, HELD), true);
  assert.equal(lostRef(undefined, HELD.replace('"Next"', '"Next" [ref=e4]')), false);
  assert.equal(lostRef(undefined, '- heading "Thank you" [level=1]'), false);
});

void test("a read waits until the page takes a press again", async () => {
  const page = reading(HELD, HELD, FORM);
  assert.equal(await readSettled(page.read, before), FORM);
  assert.equal(page.reads(), 3);
});

void test("a page that takes a press is read once", async () => {
  const page = reading(FORM);
  assert.equal(await readSettled(page.read, before), FORM);
  assert.equal(page.reads(), 1);
});

void test("a page that keeps every press out is read as it is, and waited for once", async () => {
  const page = reading(HELD);
  assert.equal(await readSettled(page.read, before, 1), HELD);
  const waited = page.reads();
  assert.equal(await readSettled(page.read, elementsOf(HELD)), HELD);
  assert.equal(page.reads(), waited + 1);
});
