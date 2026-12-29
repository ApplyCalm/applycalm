// What comes late to a kept CV import (ARCHITECTURE §7, step 1): files dropped for an import that has
// moved on, a file that never opens, and a stopped run whose program still ends. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { CvFileRow } from "../../src/shared/import.ts";
import { counted } from "../held.ts";
import { BYTES, FILE, LIMIT, SAVE, finds, importOn, reviewIn } from "./kept-import.ts";

const LATE = "late.pdf";
type Made = ReturnType<typeof importOn>;

/** Drops LATE for the import `to`, as a page that has just read its bytes does. */
const drop = ({ kept }: Made, to: number) =>
  kept.add(to, [LATE], (files) => files.add([{ name: LATE, bytes: BYTES }]));

void test("files dropped before a run leave the review it brought, and say so", LIMIT, async () => {
  const made = importOn(finds);
  const { kept, add, heard } = made;
  await add();
  const { id: to } = await kept.open(null);
  await kept.find();
  const { id: review } = reviewIn(await kept.open(null));
  kept.keep({ review, field: "cv-0-name", value: "Help desk" });
  const before = heard.length;
  assert.deepEqual(
    (await drop(made, to)).map(({ name }) => name),
    [FILE],
  );
  const state = await kept.open(null);
  assert.deepEqual(reviewIn(state).values, { "cv-0-name": "Help desk" });
  assert.deepEqual([state.files.length, state.late, heard.length], [1, [LATE], before + 1]);
  // Back at the files, the same drop belongs to them.
  kept.startOver("review");
  const files = await kept.open(null);
  assert.deepEqual(files.late, []);
  await drop(made, files.id);
  const { files: rows, late } = await kept.open(null);
  assert.deepEqual([rows.length, late], [2, []]);
});

void test(
  "files dropped for an import that was removed or saved join no other",
  LIMIT,
  async () => {
    for (const end of ["removed", "saved"] as const) {
      const made = importOn(finds);
      const { kept, add } = made;
      await add();
      const { id: to } = await kept.open(null);
      if (end === "saved") {
        await kept.find();
        await kept.save(SAVE);
      } else kept.startOver("files");
      await drop(made, to);
      const { files, late } = await kept.open(null);
      assert.deepEqual([files, late], [[], [LATE]]);
    }
  },
);

void test("two batches of one drop join the same import", LIMIT, async () => {
  const made = importOn(finds);
  const { id: to } = await made.kept.open(null);
  await made.kept.add(to, [FILE], (files) => files.add([{ name: FILE, bytes: BYTES }]));
  await drop(made, to);
  assert.equal((await made.kept.open(null)).files.length, 2);
});

void test("a file that never opens holds no import after its own", LIMIT, async () => {
  const { kept, add } = importOn(finds);
  void kept.change(() => new Promise(() => {}));
  assert.equal((await kept.open(null)).opening, true);
  kept.startOver("files");
  await add();
  assert.equal((await kept.find()).kind, "found");
});

/** A harness whose first program goes on after Stop until the test ends it, and that finds next. */
function endsSlowly() {
  const [atWork, ends] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  let started = 0;
  const harness = () => {
    started += 1;
    if (started > 1) return finds();
    return fakeHarness([], { waits: true, halted: () => ends.promise }, () => {
      atWork.resolve();
      return Promise.resolve();
    });
  };
  return { harness, atWork: atWork.promise, end: ends.resolve, started: () => started };
}

void test(
  "a stopped run says that it stops until its program ends, and none starts before",
  LIMIT,
  async () => {
    const { harness, atWork, end, started } = endsSlowly();
    const { kept, add, heard } = importOn(harness);
    await add();
    const first = kept.find();
    await atWork;
    assert.equal((await kept.open(null)).stopping, false);
    kept.stop();
    const stopped = await kept.open(null);
    assert.deepEqual([stopped.phase, stopped.stopping], [{ kind: "files" }, true]);
    const second = kept.find();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(started(), 1);
    const before = heard.length;
    end();
    assert.deepEqual(await first, { kind: "cancelled" });
    assert.equal((await second).kind, "found");
    assert.equal(started(), 2);
    assert.ok(heard.length > before);
    assert.equal((await kept.open(null)).stopping, false);
  },
);

void test("the page hears that a stopped run has ended", LIMIT, async () => {
  const { harness, atWork, end } = endsSlowly();
  const { kept, add, heard } = importOn(harness);
  await add();
  const finding = kept.find();
  await atWork;
  kept.stop();
  const before = heard.length;
  end();
  await finding;
  assert.equal(heard.length, before + 1);
  assert.equal((await kept.open(null)).stopping, false);
});

void test("the page open as a Save ends hears what it kept, whichever pressed", LIMIT, async () => {
  const { kept, add, hold } = importOn(finds);
  await kept.open(7);
  await add();
  await kept.find();
  assert.equal((await kept.open(null)).saved, null);
  const writes = Promise.withResolvers<void>();
  hold.until = writes.promise;
  const over = new AbortController();
  const saving = kept.save(SAVE).finally(() => over.abort());
  // The person left and came back. This page did not press Save.
  const { id: review } = reviewIn(await kept.open(null));
  writes.resolve();
  const opened = [];
  while (!over.signal.aborted) {
    opened.push(kept.open(null));
    await new Promise((resolve) => setImmediate(resolve));
  }
  const result = await saving;
  // One that was asked for as the Save ran has either seen its review or is told that it ended.
  for (const { phase, saved } of await Promise.all(opened))
    assert.ok(phase.kind === "review" ? phase.id === review : saved?.during);
  assert.deepEqual(result, { kind: "saved", cvs: [1], leftOut: [], application: 7 });
  assert.deepEqual((await kept.open(null)).saved, { review, during: false, result });
});

void test("an import keeps nothing of the edits of its files that are over", LIMIT, async () => {
  const { kept } = importOn(finds);
  // What an edit answers with, which the import has no use for once it is over.
  const answers = counted();
  const edits = async () => {
    for (let at = 0; at < 8; at += 1)
      await kept.change(() => {
        const rows: readonly CvFileRow[] = [];
        answers.add(rows);
        return rows;
      });
  };
  await edits();
  assert.equal(answers.made(), 8);
  assert.equal(await answers.held(0), 0);
  assert.equal((await kept.open(null)).opening, false);
});
