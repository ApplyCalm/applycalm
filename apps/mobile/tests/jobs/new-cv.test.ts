// A new CV from a file on the phone: what the person sees of the import on the computer, each press
// once, and what is said where an answer was lost. The test plays the computer. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { LIMIT } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { callsOf, callTo, refuse } from "../../../../packages/core/tests/phone-side/open-here.ts";
import {
  AGENT,
  answers,
  BYTES,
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
  "a file goes to the computer, and the AI the person read of gets it at their press alone",
  LIMIT,
  () =>
    openedNewCv(NONE, async ({ guest, cv, shown, moves }) => {
      void cv.give(picked);
      assert.equal(cv.shown().sending, "file");
      const sent = await answers(guest, ["addNewCvFile", 1], "here");
      assert.deepEqual(sent, {
        name: FILE.name,
        size: 9,
        from: 0,
        bytes: Buffer.from(BYTES).toString("base64"),
      });
      await answers(guest, ["getCvImport", 2], { now: { ...ready(), file: MINE }, saved: null });
      await shown(({ now, sending }) => now?.kind === "file" && sending === undefined);
      assert.equal(callsOf(guest, "readCvImport").length, 0);
      void cv.read();
      void cv.read();
      const asked = await answers(guest, ["readCvImport", 1], "done");
      assert.deepEqual(asked, { import: "a.1", to: AGENT });
      await answers(guest, ["getCvImport", 3], { now: { ...reading(), file: MINE }, saved: null });
      await shown(({ now }) => now?.kind === "reading");
      await moves(4, { ...review(), file: MINE });
      const now = await shown(({ draft }) => draft !== undefined);
      assert.deepEqual(
        [now.end, now.told, callsOf(guest, "readCvImport").length],
        [undefined, undefined, 1],
      );
    }),
);

void test(
  "each reason the computer turns a file away is told, over the button that picks one again",
  LIMIT,
  async () => {
    for (const [answer, told] of [
      ["busy", "fileBusy"],
      ["tooBig", "fileTooBig"],
      ["notCv", "fileNotCv"],
      ["unopened", "fileUnopened"],
      ["pictures", "filePictures"],
      ["apart", "fileCut"],
    ] as const)
      await openedNewCv(NONE, async ({ guest, cv, shown }) => {
        void cv.give(picked);
        await answers(guest, ["addNewCvFile", 1], answer);
        await shown((now) => now.told === told && now.sending === undefined);
        await answers(guest, ["getCvImport", 2], { ...NONE });
        assert.equal((await shown(({ old }) => !old)).told, told);
      });
  },
);

const opening = { ...ready("a.2"), file: MINE, opening: true } as const;

void test(
  "a file that can't be opened says why, also where the phone saw the computer open it",
  LIMIT,
  async () => {
    for (const isAnswerFirst of [true, false])
      await openedNewCv(NONE, async ({ guest, cv, shown, moves }) => {
        void cv.give(picked);
        await callTo(guest, "addNewCvFile");
        await moves(2, opening);
        await shown(({ now }) => now?.kind === "file");
        if (!isAnswerFirst) {
          await moves(3, NONE);
          assert.equal((await shown(({ now }) => now?.kind === "none")).end, undefined);
        }
        await answers(guest, ["addNewCvFile", 1], "unopened");
        await answers(guest, ["getCvImport", isAnswerFirst ? 3 : 4], { ...NONE });
        const { told, end } = await shown((now) => now.now?.kind === "none" && !now.sending);
        assert.deepEqual([told, end], ["fileUnopened", undefined]);
      });
  },
);

void test("a file that stayed as another did not come is news again once it ends", LIMIT, () =>
  openedNewCv(ready(), async ({ guest, cv, shown, moves }) => {
    void cv.give(picked);
    await answers(guest, ["addNewCvFile", 1], "pictures");
    await answers(guest, ["getCvImport", 2], { now: ready(), saved: null });
    await moves(3, NONE);
    assert.equal((await shown((now) => now.end !== undefined)).end?.how, "gone");
  }),
);

void test("another file takes the place of the first one, which is no news", LIMIT, () =>
  openedNewCv(ready(), async ({ guest, cv, shown }) => {
    void cv.give(picked);
    await answers(guest, ["addNewCvFile", 1], "here");
    const next = { ...ready("a.2"), file: MINE };
    await answers(guest, ["getCvImport", 2], { now: next, saved: null });
    const { now, end, told } = await shown(({ sending }) => sending === undefined);
    assert.deepEqual([now, end, told], [next, undefined, undefined]);
  }),
);

void test("a file whose opening failed while the app was closed is told as not there", LIMIT, () =>
  openedNewCv(opening, async ({ shown, moves }) => {
    await moves(2, NONE);
    const { end, told } = await shown(({ now }) => now?.kind === "none");
    assert.deepEqual([end, told], [undefined, "fileNotKept"]);
  }),
);

void test("Save sends what the person left, and the CV then opens", LIMIT, () =>
  openedNewCv(review(), async ({ guest, cv, shown }) => {
    cv.write("cv-0-name", "Help desk");
    cv.write("cv-0-summary", "");
    cv.write("contact-email", "");
    void cv.save();
    // Nothing changes under a Save that is on its way.
    cv.write("cv-0-name", "Too late");
    const sent = await answers(guest, ["saveCvImport", 1], { saved: "7" });
    assert.deepEqual(sent, {
      import: "a.2",
      mark: "b".repeat(64),
      kept: {
        cvs: [{ file: FILE.name, name: "Help desk", title: "Engineer", noSummary: true }],
        contact: { email: "" },
        keep: ["help"],
        links: [],
      },
    });
    const { end, draft } = await shown((now) => now.end !== undefined);
    assert.deepEqual(end, { how: "saved", cv: "7", here: true, changed: false });
    assert.equal(draft, undefined);
  }),
);

void test("nothing changes in a review the computer saves", LIMIT, () =>
  openedNewCv(review("a.2", { saving: true }), async ({ cv }) => {
    cv.write("cv-0-name", "Too late");
    assert.deepEqual(cv.shown().draft?.changes, {});
  }),
);

void test("a review with something to mend is not sent", LIMIT, () =>
  openedNewCv(review(), async ({ guest, cv }) => {
    cv.write("cv-0-name", " ");
    await cv.save();
    assert.equal(callsOf(guest, "saveCvImport").length, 0);
  }),
);

void test(
  "a CV saved elsewhere says so, and whether changes made here are missing from it",
  LIMIT,
  async () => {
    for (const changed of [true, false])
      await openedNewCv(review(), async ({ cv, shown, moves }) => {
        if (changed) cv.write("keep-help", "");
        await moves(2, savedBy(false));
        const { end } = await shown((now) => now.end !== undefined);
        assert.deepEqual(end, { how: "saved", cv: "7", here: false, changed });
        cv.begin();
        assert.equal(cv.shown().end, undefined);
      });
  },
);

void test("a review that changed on the computer keeps what the person changed here", LIMIT, () =>
  openedNewCv(review(), async ({ guest, cv, shown }) => {
    cv.write("entry-help-name", "Help centre");
    void cv.save();
    await answers(guest, ["saveCvImport", 1], "changedSince");
    const next = review("a.2", { values: { "cv-0-name": "Desk" }, mark: "c".repeat(64) });
    await answers(guest, ["getCvImport", 2], { now: next, saved: null });
    const now = await shown(({ sending }) => sending === undefined);
    assert.equal(now.told, "changedSince");
    assert.deepEqual(now.draft?.changes, { "entry-help-name": "Help centre" });
    assert.equal(now.draft.base.mark, "c".repeat(64));
  }),
);

void test(
  "an edit made on both sides is before the person until they save over it or take it",
  LIMIT,
  () =>
    openedNewCv(review(), async ({ cv, shown, moves }) => {
      cv.write("cv-0-name", "Help desk");
      const mark = "c".repeat(64);
      await moves(2, review("a.2", { values: { "cv-0-name": "Desk" }, mark }));
      const { draft, told } = await shown(({ draft: one }) => one?.base.mark === mark);
      assert.deepEqual(
        [draft?.changes, draft?.theirs, told],
        [{ "cv-0-name": "Help desk" }, { "cv-0-name": "Desk" }, undefined],
      );
      cv.takeTheirs();
      const taken = cv.shown().draft;
      assert.deepEqual([taken?.changes, taken?.theirs, taken?.base.mark], [{}, {}, mark]);
    }),
);

void test(
  "what was found is gone once someone starts over there, which the phone says",
  LIMIT,
  () =>
    openedNewCv(review(), async ({ cv, shown, moves }) => {
      cv.write("cv-0-name", "Help desk");
      await moves(2, ready("a.2"));
      const now = await shown(({ draft }) => draft === undefined);
      assert.deepEqual([now.now?.kind, now.told], ["file", "changedSince"]);
    }),
);

void test(
  "Stop and Discard tell what the computer did, and an import removed here is no news",
  LIMIT,
  () =>
    openedNewCv(reading(), async ({ guest, cv, shown }) => {
      void cv.stop();
      await answers(guest, ["stopCvImport", 1], "done");
      await answers(guest, ["getCvImport", 2], { now: ready("a.2"), saved: null });
      const stopped = await shown(({ sending }) => sending === undefined);
      assert.deepEqual([stopped.now?.kind, stopped.told], ["file", "runStopped"]);
      void cv.drop();
      assert.deepEqual(await answers(guest, ["dropCvImport", 1], "done"), { import: "a.2" });
      await answers(guest, ["getCvImport", 3], { ...NONE });
      const dropped = await shown(({ now }) => now?.kind === "none");
      assert.deepEqual([dropped.end, dropped.told], [undefined, undefined]);
    }),
);

void test(
  "a file added at the computer makes the import its own, which ends nothing",
  LIMIT,
  async () => {
    for (const [before, told] of [
      [ready(), undefined],
      [review(), "changedSince"],
    ] as const)
      await openedNewCv(before, async ({ shown, moves }) => {
        await moves(2, { kind: "other" });
        const now = await shown((one) => one.now?.kind === "other");
        assert.deepEqual([now.end, now.told], [undefined, told]);
      });
  },
);

void test("an import that is gone says so without a word on whether it was saved", LIMIT, () =>
  openedNewCv(ready(), async ({ cv, shown, moves }) => {
    await moves(2, NONE);
    const { end } = await shown((now) => now.end !== undefined);
    assert.deepEqual(end, { how: "gone", cv: null, here: false, changed: false });
    // A new file takes the place of that.
    void cv.give(picked);
    assert.equal(cv.shown().end, undefined);
  }),
);

void test(
  "a press the computer refuses or has another AI for is told, and can be made again",
  LIMIT,
  () =>
    openedNewCv(ready(), async ({ guest, cv, shown }) => {
      void cv.read();
      await answers(guest, ["readCvImport", 1], "agentChanged");
      const claude = { ...AGENT, provider: "claude", model: "claude/opus" } as const;
      await answers(guest, ["getCvImport", 2], { now: { ...ready(), agent: claude }, saved: null });
      await shown(
        ({ now, told }) =>
          told === "agentChanged" && now?.kind === "file" && now.agent?.provider === "claude",
      );
      void cv.read();
      const again = await callTo(guest, "readCvImport", 2);
      assert.deepEqual(again.input, { import: "a.1", to: claude });
      await refuse(guest, again);
      await shown(({ told }) => told === "notTaken");
    }),
);

void test(
  "a phone that has just started begins with what the AI found, and says nothing of before",
  LIMIT,
  () =>
    openedNewCv({ now: review(), saved: null }, async ({ cv }) => {
      const { told, end, draft } = cv.shown();
      assert.deepEqual([told, end, draft?.changes], [undefined, undefined, {}]);
    }),
);
