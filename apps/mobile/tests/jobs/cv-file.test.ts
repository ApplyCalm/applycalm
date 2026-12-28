// A file from the phone for one of the person's CVs: its parts, how far it is, the stop, and what is
// told of it. The test plays the computer. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CV_FILE_BYTES_MAX,
  type CvFileAnswer,
  FILE_PART_BYTES,
} from "@applycalm/core/phone-link/cvs";
import { Schema } from "effect";
import type { OpenCv } from "../../src/jobs/open-cv.ts";
import { LIMIT } from "../link/phone-here.ts";
import type { Guest } from "../link/test-computer.ts";
import { answers, comesBack, FILE, MAPS, openedCv } from "./cv-here.ts";
import { callsOf, callTo, refuse } from "./open-here.ts";

const NEXT = { ...MAPS, mark: "b".repeat(64) };
const GIVEN = { ...NEXT, file: FILE };
/** Two parts and a half. */
const BYTES = Uint8Array.from({ length: FILE_PART_BYTES * 2.5 }, (_, at) => at % 251);
const readPart = Schema.decodeUnknownSync(
  Schema.Struct({
    id: Schema.String,
    mark: Schema.String,
    name: Schema.String,
    size: Schema.Int,
    from: Schema.Int,
    bytes: Schema.Uint8ArrayFromBase64,
  }),
);

const gives = (cv: OpenCv, bytes = BYTES) => cv.give({ name: FILE.name, bytes }, MAPS.mark);
/** Answers the `count`th part that `guest` hears, and tells what was in it. */
const part = async (guest: Guest, count: number, value: CvFileAnswer) =>
  readPart(await answers(guest, ["addCvOwnFile", count], value));

void test("a file goes in parts, each after the last, and the CV then shows it", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    void gives(cv);
    assert.deepEqual([cv.shown().sending, cv.shown().file?.name], ["file", "Rana.pdf"]);
    // Nothing else can be pressed meanwhile.
    void cv.remove();
    void gives(cv);
    const parts = [await part(guest, 1, "more")];
    assert.deepEqual((await shown(({ file }) => file?.share === 0.4)).file?.step, "goes");
    parts.push(await part(guest, 2, "more"));
    assert.equal((await shown(({ file }) => file?.step === "last")).file?.share, 0.8);
    parts.push(await part(guest, 3, "done"));
    const whole = Buffer.concat(parts.map(({ bytes }) => bytes));
    assert.equal(Buffer.compare(whole, BYTES), 0);
    assert.deepEqual(
      parts.map(({ bytes: _bytes, ...said }) => said),
      [0, FILE_PART_BYTES, FILE_PART_BYTES * 2].map((from) => ({
        id: "4",
        mark: MAPS.mark,
        name: "Rana.pdf",
        size: BYTES.length,
        from,
      })),
    );
    await answers(guest, ["cvToEdit", 2], GIVEN);
    const now = await shown(({ sending }) => sending === undefined);
    assert.deepEqual([now.told, now.cv?.file], ["fileAdded", FILE]);
    assert.deepEqual(
      ["addCvOwnFile", "removeCv"].map(
        (name) => guest.heard.filter((one) => one.type === "call" && one.name === name).length,
      ),
      [3, 0],
    );
  }),
);

void test(
  "each reason the computer turns a file away is told, and sends no more",
  LIMIT,
  async () => {
    const ends = [
      ["tooBig", "fileTooBig"],
      ["notCv", "fileNotCv"],
      ["unopened", "fileUnopened"],
      ["apart", "fileCut"],
    ] as const;
    for (const [answer, told] of ends)
      await openedCv(async ({ guest, cv, shown }) => {
        void gives(cv);
        await part(guest, 1, answer);
        await shown((now) => now.told === told && now.sending === undefined);
        assert.equal(callsOf(guest, "addCvOwnFile").length, 1);
        // The CV is as it was, so another file can be picked at once.
        void gives(cv);
        assert.equal(cv.shown().told, undefined);
        assert.equal((await part(guest, 2, "more")).from, 0);
      });
  },
);

void test("a CV that changed on the computer gets no file, and shows as it is now", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    void gives(cv);
    await part(guest, 1, "changedSince");
    await answers(guest, ["cvToEdit", 2], { ...NEXT, title: "Map maker" });
    const now = await shown(({ sending }) => sending === undefined);
    assert.deepEqual([now.told, now.cv?.title], ["fileChanged", "Map maker"]);
    void gives(cv);
    await part(guest, 2, "gone");
    await answers(guest, ["cvToEdit", 3], null);
    assert.equal((await shown(({ end }) => end !== undefined)).end, "gone");
  }),
);

void test("the person stops a file, and nothing more of it is sent", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    void gives(cv);
    const first = await callTo(guest, "addCvOwnFile");
    cv.stopFile();
    await shown(({ told, sending }) => told === "fileStopped" && sending === undefined);
    // The answer to the part that was on its way comes late, and leads to no other.
    await guest.end.send({ type: "answer", id: first.id, done: true, value: "more" });
    void gives(cv, BYTES.subarray(0, 9));
    assert.deepEqual((await part(guest, 2, "done")).bytes.length, 9);
    // The last part is all of this file, so a stop comes too late for it.
    await answers(guest, ["cvToEdit", 2], GIVEN);
    assert.equal((await shown(({ sending }) => sending === undefined)).told, "fileAdded");
  }),
);

void test("a stop once the last part is on its way changes nothing", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    void gives(cv, BYTES.subarray(0, 9));
    await shown(({ file }) => file?.step === "last");
    cv.stopFile();
    await part(guest, 1, "done");
    await answers(guest, ["cvToEdit", 2], GIVEN);
    assert.equal((await shown(({ sending }) => sending === undefined)).told, "fileAdded");
  }),
);

void test("a connection that ends midway ends the file, and nothing is sent again", LIMIT, () =>
  openedCv(async ({ at, guest, cv, shown }) => {
    void gives(cv);
    await part(guest, 1, "more");
    await callTo(guest, "addCvOwnFile", 2);
    const back = comesBack(at);
    await shown(({ told, sending }) => told === "fileCut" && sending === undefined);
    await answers(await back, ["cvToEdit", 1], MAPS);
    const now = await shown(({ old }) => !old);
    assert.equal(now.told, "fileCut");
    assert.equal(callsOf(await back, "addCvOwnFile").length, 0);
  }),
);

void test("a file whose last answer was lost is told from the CV", LIMIT, async () => {
  const ends = [
    ["fileAdded", GIVEN],
    ["fileCut", MAPS],
    ["fileChanged", { ...NEXT, title: "Map maker" }],
  ] as const;
  for (const [told, now] of ends)
    await openedCv(async ({ at, guest, cv, shown }) => {
      void gives(cv, BYTES.subarray(0, 9));
      await callTo(guest, "addCvOwnFile");
      const back = comesBack(at);
      await shown((one) => one.told === "lost" && one.sending === "file");
      await answers(await back, ["cvToEdit", 1], now);
      assert.equal((await shown(({ sending }) => sending === undefined)).told, told);
    });
});

void test("a refusal of the computer is told as of any press", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    void gives(cv);
    await refuse(guest, await callTo(guest, "addCvOwnFile"));
    await answers(guest, ["cvToEdit", 2], MAPS);
    assert.equal((await shown(({ sending }) => sending === undefined)).told, "notTaken");
  }),
);

void test("a file picked while the phone was away waits for the connection", LIMIT, () =>
  openedCv(async ({ at, cv, shown }) => {
    // Android puts the app away while its box for picking is open.
    at.link.back();
    void gives(cv, BYTES.subarray(0, 9));
    assert.deepEqual([cv.shown().sending, cv.shown().file?.step], ["file", "waits"]);
    const back = await comesBack(at);
    assert.equal((await part(back, 1, "done")).mark, MAPS.mark);
    await shown(({ sending }) => sending === "file");
  }),
);

void test("a file that waits for the connection can be stopped too", LIMIT, () =>
  openedCv(async ({ at, cv, shown }) => {
    at.link.back();
    void gives(cv);
    cv.stopFile();
    await shown(({ told }) => told === "fileStopped");
    const back = await comesBack(at);
    await answers(back, ["cvToEdit", 1], MAPS);
    await shown(({ old }) => !old);
    assert.equal(callsOf(back, "addCvOwnFile").length, 0);
  }),
);

void test("a file the phone turns away itself is told and never sent", LIMIT, () =>
  openedCv(async ({ guest, cv }) => {
    assert.equal(CV_FILE_BYTES_MAX, 10 * 1024 * 1024);
    for (const [picked, told] of [
      ["tooBig", "fileTooBig"],
      ["unread", "fileUnread"],
      ["closed", undefined],
    ] as const) {
      cv.heard();
      await cv.give(picked, MAPS.mark);
      assert.deepEqual([cv.shown().told, cv.shown().sending], [told, undefined]);
    }
    assert.equal(callsOf(guest, "addCvOwnFile").length, 0);
  }),
);
