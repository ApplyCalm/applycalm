// A new CV from a file on the phone: what the person sees of the import on the computer, each press
// once, and what is said where an answer was lost. The test plays the computer. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import type { PhoneCvImport } from "@applycalm/core/phone-link/cv-import";
import { LIMIT } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { callsOf, callTo, refuse } from "../../../../packages/core/tests/phone-side/open-here.ts";
import { comesBack as returns } from "./cv-here.ts";
import {
  AGENT,
  answers,
  FILE,
  IMPORT_CALLS,
  NONE,
  openedNewCv,
  reading,
  ready,
  review,
} from "./new-cv-here.ts";

const BYTES = Uint8Array.from({ length: 9 }, (_, at) => at);
const digest = createHash("sha256").update(BYTES).digest("hex");
const MINE = { ...FILE, digest };
const picked = { name: FILE.name, reading: Promise.resolve(BYTES) };
const comesBack = (at: Parameters<typeof returns>[0]) => returns(at, 2, IMPORT_CALLS);
const savedBy = (here: boolean, now: PhoneCvImport["now"] = { kind: "none" }): PhoneCvImport => ({
  now,
  saved: { import: "a.2", cv: "7", here },
});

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

void test("a review with something to mend is not sent", LIMIT, () =>
  openedNewCv(review(), async ({ guest, cv }) => {
    cv.write("cv-0-name", " ");
    await cv.save();
    assert.equal(callsOf(guest, "saveCvImport").length, 0);
  }),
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
