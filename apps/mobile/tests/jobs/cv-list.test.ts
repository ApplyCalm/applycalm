// The person's CVs on the phone, asked for as the person comes to the list, and the small picture of
// each. The test plays the computer.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhoneCvs } from "@applycalm/core/phone-link/cvs";
import { FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import type { Schema } from "effect";
import { CvCovers, coverOf } from "../../src/jobs/cv-covers.ts";
import { CvList } from "../../src/jobs/cv-list.ts";
import type { CallEnd } from "@applycalm/core/phone-side/calls";
import {
  connection,
  here,
  LIMIT,
  needs,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { allowed, answers, comesBack } from "./cv-here.ts";
import { callsOf, callTo, refuse } from "../../../../packages/core/tests/phone-side/open-here.ts";

const row = (id: string, name: string): PhoneCvs["cvs"][number] => ({
  id,
  name,
  language: "en",
  title: "",
  lastUsedAt: null,
});
const names = (list: CvList) =>
  list
    .shown()
    .rows?.map(({ name }) => name)
    .join();

void test("the list is read as the person comes to it, and again each time they do", LIMIT, () =>
  here(async (at) => {
    const guest = await allowed(at);
    const list = new CvList(at.link);
    assert.equal(callsOf(guest, "listCvs").length, 0);
    list.watched(true);
    assert.equal(await answers(guest, ["listCvs", 1], { cvs: [row("4", "Maps")] }), undefined);
    await until(() => names(list) === "Maps");
    await guest.end.send(needs());
    list.watched(false);
    list.watched(true);
    await answers(guest, ["listCvs", 2], { cvs: [row("5", "Teaching"), row("4", "Maps")] });
    await until(() => names(list) === "Teaching,Maps");
    assert.equal(callsOf(guest, "listCvs").length, 2);
  }),
);

void test(
  "an empty list looks again as the computer speaks, so a first CV comes by itself",
  LIMIT,
  () =>
    here(async (at) => {
      const guest = await allowed(at);
      const list = new CvList(at.link);
      list.watched(true);
      await answers(guest, ["listCvs", 1], { cvs: [] });
      await until(() => list.shown().rows?.length === 0);
      await guest.end.send(needs());
      await answers(guest, ["listCvs", 2], { cvs: [row("4", "Maps")] });
      await until(() => names(list) === "Maps");
    }),
);

void test(
  "the person hears why there is no list, and an old one stays under the reason",
  LIMIT,
  () =>
    here(async (at) => {
      const guest = await allowed(at);
      const list = new CvList(at.link);
      list.watched(true);
      await refuse(guest, await callTo(guest, "listCvs"));
      await until(() => list.shown().trouble === "failed");
      list.again();
      assert.equal(list.shown().trouble, undefined);
      await answers(guest, ["listCvs", 2], { cvs: [row("4", "Maps")] });
      await until(() => names(list) === "Maps");
      const again = await comesBack(at);
      await refuse(again, await callTo(again, "listCvs"));
      await until(() => list.shown().trouble === "failed");
      assert.equal(names(list), "Maps");
      await at.link.forget();
      assert.equal(list.shown().rows, undefined);
    }),
);

void test("a computer from before the CVs is not asked for them", LIMIT, () =>
  here(async (at) => {
    const guest = await allowed(at, FIRST_CALLS);
    const list = new CvList(at.link);
    list.watched(true);
    await until(() => list.shown().trouble === "updateComputer");
    assert.equal(callsOf(guest, "listCvs").length, 0);
  }),
);

const PICTURE = {
  pages: 2,
  width: 3,
  height: 4,
  jpeg: "AAAA",
  text: "",
  mark: "a".repeat(64),
};

/** The small pictures, whose calls the test answers in turn. */
function coversHere() {
  const calls: { readonly input: Schema.Json; readonly answer: (end: CallEnd) => void }[] = [];
  const covers = new CvCovers((name, input) => {
    assert.equal(name, "cvPicture");
    const { promise, resolve } = Promise.withResolvers<CallEnd>();
    calls.push({ input, answer: resolve });
    return promise;
  });
  return { covers, calls };
}
const TWO = [
  { id: "4", own: false },
  { id: "5", own: true },
];
const done = (value: Schema.Json): CallEnd => ({ state: "done", value });

void test(
  "the first page of each CV comes one after another, of the file that goes",
  LIMIT,
  async () => {
    const { covers, calls } = coversHere();
    covers.want(TWO);
    covers.want(TWO);
    assert.deepEqual(
      calls.map(({ input }) => input),
      [{ id: "4", own: false, page: 1 }],
    );
    calls[0]?.answer(done({ ...PICTURE }));
    const second = await until(() => calls[1]);
    assert.deepEqual(second.input, { id: "5", own: true, page: 1 });
    // A Word file has none, and is not asked for again.
    second.answer(done("noPicture"));
    await until(() => covers.shown().size === 2);
    assert.equal(coverOf(covers.shown(), "5", true), undefined);
    covers.want(TWO);
    assert.equal(coverOf(covers.shown(), "4", false), PICTURE.jpeg);
    assert.equal(coverOf(covers.shown(), "4", true), undefined);
    assert.equal(calls.length, 2);
  },
);

void test(
  "the pictures go as the person leaves the list, also one still on its way",
  LIMIT,
  async () => {
    const { covers, calls } = coversHere();
    covers.want(TWO);
    covers.forget();
    calls[0]?.answer(done({ ...PICTURE }));
    covers.want(TWO);
    await until(() => calls.length === 2);
    assert.equal(coverOf(covers.shown(), "4", false), undefined);
  },
);

void test("a list this app cannot read says that the app is too old", LIMIT, () =>
  here(async (at) => {
    const guest = await allowed(at);
    const list = new CvList(at.link);
    list.watched(true);
    await answers(guest, ["listCvs", 1], null);
    await connection(at.link, "updatePhone");
    assert.equal(list.shown().rows, undefined);
  }),
);
