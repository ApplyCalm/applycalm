// The switches of the CV changes card, which show only what the app kept of them.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cvKeeps,
  isKept,
  type Keeping,
  moveSwitches,
  reconciled,
  switchesFor,
} from "../../../src/renderer/workspace/cv-keep.ts";

/** A card with no switch moved, whose moves the test keeps or fails, the first one first. */
function card(key: string) {
  const saves: PromiseWithResolvers<void>[] = [];
  const turn = (index: number, kept: boolean) =>
    moveSwitches(
      (by) => cvKeeps.change(key, by),
      ({ moved }: Keeping) => ({ moved: new Map([...moved, [index, kept]]), before: undefined }),
      () => {
        const save = Promise.withResolvers<void>();
        saves.push(save);
        return save.promise;
      },
    );
  return { saves, turn, shows: () => [...cvKeeps.get(key).moved] };
}

void test("a switch the app could not keep goes back, and one it kept stays", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const { saves, turn, shows } = card("one");
  const kept = turn(0, false);
  saves[0]?.resolve();
  await kept;
  const lost = turn(0, true);
  assert.deepEqual(shows(), [[0, true]]);
  saves[1]?.reject(new Error("Cannot save"));
  await lost;
  assert.deepEqual(shows(), [[0, false]]);
  assert.equal(cvKeeps.get("one").moving, undefined);
});

void test("of two moves at once, the last one says what the app has", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const brought = card("brought");
  const both = [brought.turn(0, false), brought.turn(1, false)];
  brought.saves[0]?.reject(new Error("Cannot save"));
  brought.saves[1]?.resolve();
  await Promise.all(both);
  assert.deepEqual(brought.shows(), [
    [0, false],
    [1, false],
  ]);
  const half = card("half");
  const some = [half.turn(0, false), half.turn(1, false)];
  half.saves[0]?.resolve();
  half.saves[1]?.reject(new Error("Cannot save"));
  await Promise.all(some);
  assert.deepEqual(half.shows(), [[0, false]]);
  const none = card("none");
  const all = [none.turn(0, false), none.turn(1, false)];
  for (const { reject } of none.saves) reject(new Error("Cannot save"));
  await Promise.all(all);
  assert.deepEqual(none.shows(), []);
});

const changeOf = (key: string) => (by: (now: Keeping) => Keeping) => cvKeeps.change(key, by);
const turnedOff =
  (index: number) =>
  ({ moved }: Keeping) => ({ moved: new Map([...moved, [index, false]]) });
const kept = () => Promise.resolve();

void test("a switch moved on a phone shows over one the app had kept before", async () => {
  const change = changeOf("phone");
  const reads = (off: readonly number[] | undefined) => {
    change((now) => reconciled(now, off));
    return [0, 1, 2].filter((index) => !isKept({ off }, cvKeeps.get("phone"), index));
  };
  const before = [2];
  const save = Promise.withResolvers<undefined>();
  const moving = moveSwitches(change, turnedOff(0), () => save.promise, before);
  assert.deepEqual(reads([2]), [0, 2], "a read from before the save takes no move away");
  save.resolve(undefined);
  await moving;
  assert.deepEqual(reads([0, 2]), [0, 2]);
  assert.deepEqual(reads([2]), [2], "the phone turned the first one on again");
  await moveSwitches(change, turnedOff(1), kept, [2]);
  assert.deepEqual([...cvKeeps.get("phone").moved], [[1, false]]);
});

void test("a move the app kept gives way to a phone's, though the next one failed", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const change = changeOf("half phone");
  const saves = [Promise.withResolvers<undefined>(), Promise.withResolvers<undefined>()] as const;
  const [first, second] = saves;
  const before = [2];
  const moves = [
    moveSwitches(change, turnedOff(0), () => first.promise, before),
    moveSwitches(change, turnedOff(1), () => second.promise, before),
  ];
  first.resolve(undefined);
  await moves[0];
  second.reject(new Error("Cannot save"));
  await moves[1];
  assert.deepEqual([...cvKeeps.get("half phone").moved], [[0, false]]);
  change((now) => reconciled(now, [2]));
  assert.deepEqual([...cvKeeps.get("half phone").moved], []);
});

void test("moves the app keeps nowhere yet stay, also once a phone's comments bring a review", async () => {
  const change = changeOf("draft");
  await moveSwitches(change, turnedOff(0), kept);
  change((now) => reconciled(now, undefined));
  assert.equal(isKept({}, cvKeeps.get("draft"), 0), false);
  change((now) => reconciled(now, []));
  assert.equal(isKept({ off: [] }, cvKeeps.get("draft"), 0), false);
});

void test("the way back from the person's own file is how the switches stood when they chose it", () => {
  const offered = [0, 1];
  const fresh = cvKeeps.get("own file");
  const chosen = switchesFor({ offered, off: [1] }, fresh, true);
  assert.deepEqual(
    [...(chosen.before ?? [])],
    [
      [0, true],
      [1, false],
    ],
  );
  // The app keeps both off now. Choosing the file once more changes no way back.
  const again = { ...fresh, ...chosen, moved: fresh.moved };
  assert.equal(switchesFor({ offered, off: [0, 1] }, again, true).before, chosen.before);
  // A phone turned the second one on, which sends the PDF, and then the person chose their file.
  const anew = switchesFor({ offered, off: [0] }, again, true);
  assert.deepEqual(
    [...(anew.before ?? [])],
    [
      [0, false],
      [1, true],
    ],
  );
});
