// A new CV from a file on the phone where an answer was lost, or came when nobody looked any more. The
// test plays the computer. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { CALL_MS } from "@applycalm/core/phone-side/calls";
import { LIMIT } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { callsOf, callTo } from "../../../../packages/core/tests/phone-side/open-here.ts";
import {
  answers,
  comesBack,
  FILE,
  MINE,
  NONE,
  openedNewCv,
  picked,
  reading,
  ready,
  review,
  savedBy,
} from "./new-cv-here.ts";

void test(
  "a file whose last answer was lost is there only once the computer says so",
  LIMIT,
  async () => {
    const other = { ...FILE, digest: "e".repeat(64) };
    for (const [now, told] of [
      [{ ...ready(), file: MINE }, undefined],
      [{ ...ready(), file: other }, "fileNotKept"],
      [{ kind: "none" }, "fileNotKept"],
      [{ kind: "other" }, "fileNotKept"],
    ] as const)
      await openedNewCv(NONE, async ({ at, guest, cv, shown }) => {
        void cv.give(picked);
        await callTo(guest, "addNewCvFile");
        const back = comesBack(at);
        // Until then it says neither that the file is there nor that it is not.
        const between = await shown(({ old }) => old);
        assert.deepEqual([between.sending, between.told], ["file", undefined]);
        await answers(await back, ["getCvImport", 1], { now: { ...now }, saved: null });
        assert.equal((await shown(({ sending }) => sending === undefined)).told, told);
      });
  },
);

void test(
  "a Save whose answer was lost is known only once the computer says what became of it",
  LIMIT,
  async () => {
    for (const [came, told, how] of [
      [savedBy(true), undefined, "saved"],
      [{ now: review(), saved: null }, "notArrived", undefined],
      // The Save is still under way there, and nobody knows yet.
      [{ now: review("a.2", { saving: true }), saved: null }, "lost", undefined],
      // ApplyCalm was closed there, so nobody can say whether it was saved before.
      [NONE, undefined, "gone"],
    ] as const)
      await openedNewCv(review(), async ({ at, guest, cv, shown }) => {
        cv.write("cv-0-name", "Help desk");
        void cv.save();
        await callTo(guest, "saveCvImport");
        const back = comesBack(at);
        const between = await shown((now) => now.told === "lost");
        assert.equal(between.end, undefined);
        // Nothing else can be pressed until it is known.
        void cv.save();
        void cv.drop();
        await answers(await back, ["getCvImport", 1], { ...came });
        const now = await shown(({ old }) => !old);
        assert.deepEqual([now.told, now.end?.how], [told, how]);
        assert.equal(callsOf(await back, "saveCvImport").length, 0);
        // What the person changed is still there while the review is.
        if (now.end === undefined)
          assert.deepEqual(now.draft?.changes, { "cv-0-name": "Help desk" });
      });
  },
);

void test(
  "a look that brings no answer in time ends the press it was for, and can be made again",
  LIMIT,
  () =>
    openedNewCv(ready(), async ({ at, guest, cv, shown }) => {
      void cv.read();
      await answers(guest, ["readCvImport", 1], "done");
      await callTo(guest, "getCvImport", 2);
      at.clock.pass(CALL_MS);
      const { sending, old } = await shown(({ trouble }) => trouble === "failed");
      assert.deepEqual([sending, old], [undefined, false]);
      cv.again();
      await answers(guest, ["getCvImport", 3], { now: reading(), saved: null });
      assert.equal((await shown(({ now }) => now?.kind === "reading")).trouble, undefined);
    }),
);

void test(
  "a look that lost its connection is made again on the next one, and is no trouble",
  LIMIT,
  () =>
    openedNewCv(ready(), async ({ at, guest, cv, shown }) => {
      const troubles: unknown[] = [];
      const close = cv.listen(() => troubles.push(cv.shown().trouble));
      void cv.read();
      await answers(guest, ["readCvImport", 1], "done");
      await callTo(guest, "getCvImport", 2);
      const back = comesBack(at);
      await answers(await back, ["getCvImport", 1], { now: reading(), saved: null });
      await shown(({ now, sending }) => now?.kind === "reading" && sending === undefined);
      close();
      assert.ok(troubles.every((trouble) => trouble === undefined));
    }),
);

void test(
  "a file that did not open after its answer was lost is told beside the one that stayed",
  LIMIT,
  () =>
    openedNewCv(ready(), async ({ at, guest, cv, shown, moves }) => {
      void cv.give(picked);
      await callTo(guest, "addNewCvFile");
      const back = await comesBack(at);
      const opening = { ...ready(), file: MINE, opening: true } as const;
      await answers(back, ["getCvImport", 1], { now: opening, saved: null });
      await shown(({ sending }) => sending === undefined);
      await moves(2, ready(), back);
      const { now, end } = await shown(({ told }) => told === "fileNotKept");
      assert.deepEqual([now, end], [ready(), undefined]);
    }),
);

void test(
  "a Save that ended after the person left opens nothing at the next new CV",
  LIMIT,
  async () => {
    for (const isLost of [false, true])
      await openedNewCv(review(), async ({ at, guest, cv, leaves, shown }) => {
        void cv.save();
        leaves();
        await callTo(guest, "saveCvImport");
        if (isLost) await answers(await comesBack(at), ["getCvImport", 1], { ...savedBy(true) });
        else await answers(guest, ["saveCvImport", 1], { saved: "7" });
        const { end, told } = await shown(({ draft }) => draft === undefined);
        assert.deepEqual([end, told], [undefined, undefined]);
      });
  },
);

void test(
  "a look from before a press neither ends the press nor undoes its answer",
  LIMIT,
  async () => {
    for (const isAnswered of [false, true])
      await openedNewCv(review(), async ({ guest, cv, shown }) => {
        cv.look();
        await callTo(guest, "getCvImport", 2);
        void cv.save();
        await callTo(guest, "saveCvImport");
        if (isAnswered) {
          await answers(guest, ["saveCvImport", 1], { saved: "7" });
          await shown(({ end }) => end?.how === "saved");
        }
        await answers(guest, ["getCvImport", 2], { now: review(), saved: null });
        if (!isAnswered) {
          // The look after it shows that the old one was heard.
          cv.look();
          await callTo(guest, "getCvImport", 3);
          assert.equal(cv.shown().sending, "save");
          cv.write("cv-0-name", "Lost");
          assert.deepEqual(cv.shown().draft?.changes, {});
          await answers(guest, ["saveCvImport", 1], { saved: "7" });
          await answers(guest, ["getCvImport", 3], { now: review(), saved: null });
        }
        await answers(guest, ["getCvImport", isAnswered ? 3 : 4], { ...savedBy(true) });
        const { end, draft } = await shown(({ now }) => now?.kind === "none");
        assert.deepEqual([end?.how, draft], ["saved", undefined]);
      });
  },
);
