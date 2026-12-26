// Edits of a saved list made faster than each is saved, such as two custom models removed at once.
import { deepEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { editsInTurn } from "../../../../src/renderer/settings/providers/edits-in-turn.ts";

const without = (gone: string) => (list: readonly string[]) => list.filter((one) => one !== gone);

/** A store that answers each save only when `answer` is called. */
function slowStore() {
  const sent: (readonly string[])[] = [];
  const waiting: ((kept: boolean) => void)[] = [];
  const save = (list: readonly string[]) =>
    new Promise<boolean>((resolve) => {
      sent.push(list);
      waiting.push(resolve);
    });
  const answer = (kept: boolean) => waiting.shift()?.(kept);
  return { sent, save, answer };
}

void test("a second removal keeps the first, though its save is still on its way", async () => {
  const { sent, save, answer } = slowStore();
  const edits = editsInTurn<readonly string[]>(["one", "two", "three"]);
  const first = edits.make(without("one"), save);
  const second = edits.make(without("two"), save);
  // The page draws the list from before both meanwhile.
  edits.read(["one", "two", "three"]);
  await Promise.resolve();
  answer(true);
  equal(await first, true);
  await Promise.resolve();
  answer(true);
  equal(await second, true);
  deepEqual(sent, [["two", "three"], ["three"]]);
});

void test("an edit after one that was not kept, or that failed, starts from what is saved", async () => {
  const edits = editsInTurn<readonly string[]>(["one", "two"]);
  equal(await edits.make(without("one"), () => Promise.resolve(false)), false);
  await rejects(
    edits.make(without("one"), () => Promise.reject(new Error("made-up failure"))),
    /made-up failure/,
  );
  let last: readonly string[] = [];
  await edits.make(without("two"), (list) => {
    last = list;
    return Promise.resolve(true);
  });
  deepEqual(last, ["one"]);
  edits.read(["four"]);
  await edits.make(without("two"), (list) => {
    last = list;
    return Promise.resolve(true);
  });
  deepEqual(last, ["four"]);
});
