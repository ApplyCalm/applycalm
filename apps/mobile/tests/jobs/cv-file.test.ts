// A file from the phone for one of the person's CVs: its parts, how far it is, the stop, and what is
// told of it. The test plays the computer. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mock, test } from "node:test";
import { type CvFileAnswer, FILE_PART_BYTES } from "@applycalm/core/phone-link/cvs";
import { Schema } from "effect";
import { canStop } from "../../src/jobs/cv-file.ts";
import type { OpenCv } from "../../src/jobs/open-cv.ts";
import { LIMIT, state } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import type { Guest } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { allowed, answers, comesBack, CV_CALLS, FILE, MAPS, openedCv } from "./cv-here.ts";
import { callsOf, callTo, refuse } from "../../../../packages/core/tests/phone-side/open-here.ts";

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

const picked = (bytes: Uint8Array) => ({ name: FILE.name, reading: Promise.resolve(bytes) });
const gives = (cv: OpenCv, bytes = BYTES) => cv.give(picked(bytes), MAPS.mark);
/** A file that takes the phone a while to read. */
const slowly = () => Promise.withResolvers<Uint8Array | "tooBig" | "unread">();
const digestOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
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
  const small = BYTES.subarray(0, 9);
  const [mine, other] = [{ digest: digestOf(small) }, { digest: digestOf(BYTES) }];
  const ends = [
    ["fileAdded", { ...NEXT, file: { ...FILE, ...mine } }],
    // The computer answers once it is done with the file, so this one was turned away.
    ["fileNotKept", MAPS],
    ["fileChanged", { ...NEXT, title: "Map maker" }],
    // The CV had a file of the same name, and something else of it changed.
    ["fileChanged", { ...NEXT, title: "Map maker", file: { ...FILE, ...other } }],
    ["fileNotKept", { ...MAPS, file: { ...FILE, ...other } }],
    // The very file the CV had takes its own place, which changes nothing.
    ["fileAdded", { ...MAPS, file: { ...FILE, ...mine } }],
    // It arrived, and then the CV changed.
    ["fileHeld", { ...NEXT, title: "Map maker", file: { ...FILE, ...mine, goes: false } }],
    // A computer from before the digest.
    ["fileAdded", GIVEN],
    ["fileChanged", { ...GIVEN, file: { ...FILE, goes: false } }],
  ] as const;
  for (const [told, now] of ends)
    await openedCv(async ({ at, guest, cv, shown }) => {
      void gives(cv, small);
      await callTo(guest, "addCvOwnFile");
      const back = comesBack(at);
      await shown((one) => one.told === "lost" && one.sending === "file");
      await answers(await back, ["cvToEdit", 1], now);
      assert.equal((await shown(({ sending }) => sending === undefined)).told, told);
    });
});

void test(
  "a file that arrived is told as such only while the CV has that very file",
  LIMIT,
  async () => {
    const small = BYTES.subarray(0, 9);
    const [mine, other] = [{ digest: digestOf(small) }, { digest: digestOf(BYTES) }];
    const ends = [
      ["fileAdded", { ...NEXT, file: { ...FILE, ...mine } }],
      ["fileHeld", { ...NEXT, file: { ...FILE, ...mine, goes: false } }],
      // Another file of the same name took its place on the computer.
      [undefined, { ...NEXT, file: { ...FILE, ...other } }],
      [undefined, NEXT],
      // A computer from before the digest.
      ["fileAdded", GIVEN],
    ] as const;
    for (const [told, now] of ends)
      await openedCv(async ({ guest, cv, shown }) => {
        void gives(cv, small);
        await part(guest, 1, "done");
        await answers(guest, ["cvToEdit", 2], now);
        assert.equal((await shown(({ sending }) => sending === undefined)).told, told);
      });
  },
);

void test(
  "a file that breaks on the phone ends as one the CV did not get, and is reported",
  LIMIT,
  () =>
    openedCv(async ({ guest, cv, desk, shown }) => {
      const said = mock.method(console, "error", () => undefined);
      try {
        const reading = Promise.reject(new RangeError("Rana.pdf is out of range"));
        await cv.give({ name: FILE.name, reading }, MAPS.mark);
        assert.deepEqual([cv.shown().file?.step, desk.way.file()], ["looks", undefined]);
        await answers(guest, ["cvToEdit", 2], MAPS);
        assert.equal((await shown(({ sending }) => sending === undefined)).told, "fileNotKept");
        assert.equal(callsOf(guest, "addCvOwnFile").length, 0);
        // The log of the phone gets no name of a file.
        const lines = said.mock.calls.map(({ arguments: words }) => words.join(" "));
        assert.deepEqual(lines, ["A CV file was not sent (RangeError)."]);
      } finally {
        said.mock.restore();
      }
    }),
);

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
    assert.equal((await shown(({ file }) => file?.step === "waits")).sending, "file");
    const back = await comesBack(at);
    await answers(back, ["cvToEdit", 1], MAPS);
    assert.equal((await part(back, 1, "done")).mark, MAPS.mark);
    await answers(back, ["cvToEdit", 2], GIVEN);
    assert.equal((await shown(({ sending }) => sending === undefined)).told, "fileAdded");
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
    for (const [reading, told] of [
      ["tooBig", "fileTooBig"],
      ["unread", "fileUnread"],
    ] as const) {
      cv.heard();
      await cv.give({ name: FILE.name, reading: Promise.resolve(reading) }, MAPS.mark);
      assert.deepEqual([cv.shown().told, cv.shown().sending], [told, undefined]);
    }
    cv.heard();
    // The phone's own box failed.
    await cv.give("unread", MAPS.mark);
    assert.equal(cv.shown().told, "fileUnread");
    assert.equal(callsOf(guest, "addCvOwnFile").length, 0);
  }),
);

void test("a file picked for one computer never goes to another one", LIMIT, () =>
  openedCv(async ({ at, guest, cv, desk }) => {
    const slow = slowly();
    const early = cv.give({ name: FILE.name, reading: slow.promise }, MAPS.mark);
    await at.link.forget();
    await state(at.link, "alone");
    const next = await allowed(at, CV_CALLS, 2);
    slow.resolve(BYTES);
    await early;
    // The box of the phone can stay open that long too.
    await gives(cv);
    assert.deepEqual(
      [cv.shown().sending, cv.shown().told, desk.way.file()],
      [undefined, undefined, undefined],
    );
    // A CV of the same number there is another CV, and gets what is picked for it.
    const there = desk.cv("4");
    assert.notEqual(there, cv);
    void gives(there, BYTES.subarray(0, 9));
    assert.equal((await part(next, 1, "more")).bytes.length, 9);
    assert.deepEqual(
      [guest, next].map((one) => callsOf(one, "addCvOwnFile").length),
      [0, 1],
    );
  }),
);

void test("one file goes at a time, whichever CV it is for", LIMIT, () =>
  openedCv(async ({ guest, cv, desk, shown }) => {
    const other = desk.cv("5");
    const slow = slowly();
    void cv.give({ name: FILE.name, reading: slow.promise }, MAPS.mark);
    // It has the way from the moment the phone reads it.
    assert.deepEqual(
      [cv.shown().file?.step, desk.way.file()],
      ["reads", { cv: "4", name: FILE.name }],
    );
    await gives(other);
    assert.equal(other.shown().sending, undefined);
    slow.resolve(BYTES);
    await part(guest, 1, "more");
    cv.stopFile();
    await shown(({ told }) => told === "fileStopped");
    assert.equal(desk.way.file(), undefined);
    void gives(other, BYTES.subarray(0, 9));
    assert.equal(other.shown().sending, "file");
    const heard = callsOf(guest, "addCvOwnFile").length;
    assert.equal((await part(guest, heard + 1, "done")).id, "5");
  }),
);

void test("a file can be stopped while the phone reads it, and then goes nowhere", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    const slow = slowly();
    const giving = cv.give({ name: FILE.name, reading: slow.promise }, MAPS.mark);
    cv.stopFile();
    await shown(({ told, sending }) => told === "fileStopped" && sending === undefined);
    slow.resolve(BYTES);
    await giving;
    assert.equal(callsOf(guest, "addCvOwnFile").length, 0);
  }),
);

void test("a file turned away before its last part can't be stopped any more", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    void gives(cv);
    await part(guest, 1, "changedSince");
    const { file } = await shown((now) => now.file?.step === "looks");
    assert.equal(file && canStop(file), false);
    await answers(guest, ["cvToEdit", 2], NEXT);
    assert.equal((await shown(({ sending }) => sending === undefined)).told, "fileChanged");
  }),
);
