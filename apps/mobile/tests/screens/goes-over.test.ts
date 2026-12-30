// A press on the card of a new need, which waits for what the person typed on the live page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { goesOver } from "../../src/screens/goes-over.ts";

/** The person at one screen, with a card of 8, on a page that is slow to take what they typed. */
function slowPage() {
  const opened: string[] = [];
  const now = { shown: ["8"], here: "live 7", holds: 0 };
  const settled: (() => void)[] = [];
  const press = goesOver<string>({
    settles: () =>
      new Promise<void>((done) => {
        settled.push(done);
      }),
    shows: (application) => now.shown.includes(application),
    here: () => now.here,
    hold: () => {
      now.holds += 1;
      return () => {
        now.holds -= 1;
      };
    },
    opens: (application) => opened.push(application),
  });
  const settle = () => {
    for (const done of settled) done();
  };
  return { opened, now, press, settle };
}

void test("it opens once the page has what was typed, and the card stays until then", async () => {
  const { opened, now, press, settle } = slowPage();
  const going = press("8");
  assert.equal(now.holds, 1);
  assert.deepEqual(opened, []);
  settle();
  await going;
  assert.deepEqual(opened, ["8"]);
  assert.equal(now.holds, 0);
});

void test("nothing opens once the person closed the card or went elsewhere", async () => {
  const closes = slowPage();
  const closed = closes.press("8");
  closes.now.shown = [];
  closes.settle();
  await closed;
  assert.deepEqual(closes.opened, []);
  const leaves = slowPage();
  const left = leaves.press("8");
  leaves.now.here = "application 7";
  leaves.settle();
  await left;
  assert.deepEqual(leaves.opened, []);
});

void test("of two presses the last one opens", async () => {
  const { opened, now, press, settle } = slowPage();
  now.shown = ["8", "9"];
  const both = [press("8"), press("9")];
  settle();
  await Promise.all(both);
  assert.deepEqual(opened, ["9"]);
  assert.equal(now.holds, 0);
});
