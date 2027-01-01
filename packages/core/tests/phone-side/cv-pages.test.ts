// The pages of a CV on the phone: asked for one at a time as the person reaches them, and dropped
// with everything that is still on its way.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Schema } from "effect";
import type { CvPage } from "../../src/phone-link/job.ts";
import type { CallEnd } from "../../src/phone-side/calls.ts";
import { CvPages } from "../../src/phone-side/cv-pages.ts";
import { LIMIT } from "./phone-here.ts";
import { until } from "./test-computer.ts";

const APPROVAL = { application: "7", revision: "a", kept: [0], own: false };
const picture = (pages = 3) => ({ pages, width: 1654, height: 2339, jpeg: "AAAA", text: "Rana" });
const done = (value: CvPage): CallEnd => ({ state: "done", value });

/** The pages and the calls they made, each of which the test answers. */
function pagesHere() {
  const calls: { readonly input: Schema.Json; readonly answer: (end: CallEnd) => void }[] = [];
  const pages = new CvPages((name, input) => {
    assert.equal(name, "cvPage");
    const { promise, resolve } = Promise.withResolvers<CallEnd>();
    calls.push({ input, answer: resolve });
    return promise;
  }, APPROVAL);
  /** Answers the `count`th call, which asked for `page`. */
  const answers = async (count: number, page: number, end: CallEnd) => {
    const call = await until(() => calls[count - 1]);
    assert.deepEqual(call.input, { ...APPROVAL, page });
    call.answer(end);
  };
  return { pages, calls, answers };
}

void test("a page is asked for as it comes into view, one at a time and once", LIMIT, async () => {
  const { pages, calls, answers } = pagesHere();
  // Nobody knows of a second page before the first came.
  pages.want([1, 2]);
  assert.equal(calls.length, 1);
  await answers(1, 1, done(picture()));
  await answers(2, 2, done(picture()));
  await until(() => pages.shown().pictures.get(2));
  assert.deepEqual([pages.shown().count, pages.shown().more], [3, false]);
  pages.want([1, 2]);
  assert.equal(calls.length, 2);
  pages.want([2, 3, 4]);
  await answers(3, 3, done(picture()));
  await until(() => pages.shown().pictures.get(3));
  assert.equal(calls.length, 3);
});

void test("a page the person left before its turn came is not asked for", LIMIT, async () => {
  const { pages, calls, answers } = pagesHere();
  pages.want([1]);
  await answers(1, 1, done(picture(9)));
  await until(() => pages.shown().pictures.get(1));
  pages.want([2, 3]);
  pages.want([7]);
  await answers(2, 2, done(picture(9)));
  await answers(3, 7, done(picture(9)));
  await until(() => pages.shown().pictures.get(7));
  assert.equal(calls.length, 3);
});

void test(
  "a page that did not come is asked for again only when the person says so",
  LIMIT,
  async () => {
    const { pages, calls, answers } = pagesHere();
    pages.want([1]);
    await answers(1, 1, { state: "unknown" });
    await until(() => (pages.shown().failed.has(1) ? true : undefined));
    pages.want([1]);
    assert.equal(calls.length, 1);
    pages.again(1);
    await answers(2, 1, done(picture()));
    await until(() => pages.shown().pictures.get(1));
    assert.equal(pages.shown().failed.size, 0);
  },
);

void test("a page the lost connection took is asked for anew once it is back", LIMIT, async () => {
  const { pages, answers } = pagesHere();
  pages.want([1]);
  await answers(1, 1, { state: "unknown" });
  await until(() => (pages.shown().failed.has(1) ? true : undefined));
  pages.resume();
  await answers(2, 1, done(picture()));
  await until(() => pages.shown().pictures.get(1));
  assert.equal(pages.shown().failed.size, 0);
});

void test("the answer changed takes every page away", LIMIT, async () => {
  const { pages, calls, answers } = pagesHere();
  pages.want([1, 2]);
  await answers(1, 1, done(picture()));
  await answers(2, 2, done("changed"));
  assert.equal(await until(() => pages.shown().none), "changed");
  assert.equal(pages.shown().pictures.size, 0);
  pages.want([1]);
  assert.equal(calls.length, 2);
});

void test("pages that are dropped are gone, and so is one that was on its way", LIMIT, async () => {
  const { pages, answers } = pagesHere();
  pages.want([1, 2]);
  await answers(1, 1, done(picture()));
  await until(() => pages.shown().pictures.get(1));
  pages.forget();
  assert.deepEqual([pages.shown().pictures.size, pages.shown().count], [0, undefined]);
  // The person is back before the computer answered, and starts at the first page.
  pages.want([1]);
  await answers(2, 2, done(picture()));
  await answers(3, 1, done(picture()));
  await until(() => pages.shown().pictures.get(1));
  assert.deepEqual([...pages.shown().pictures.keys()], [1]);
});

void test(
  "pages nobody sees are dropped, and read again once the person is back",
  LIMIT,
  async () => {
    const { pages, calls, answers } = pagesHere();
    pages.want([1]);
    await answers(1, 1, done(picture()));
    await until(() => pages.shown().pictures.get(1));
    pages.watched(false);
    assert.deepEqual([pages.shown().pictures.size, pages.shown().count], [0, undefined]);
    // Their screen still says which pages would be in view.
    pages.want([1]);
    assert.equal(calls.length, 1);
    pages.watched(true);
    await answers(2, 1, done(picture()));
    await until(() => pages.shown().pictures.get(1));
    assert.equal(calls.length, 2);
  },
);

void test("a page that says it is of no pages did not come", LIMIT, async () => {
  const { pages, answers } = pagesHere();
  pages.want([1]);
  await answers(1, 1, done(picture(0)));
  await until(() => pages.shown().failed.has(1) || pages.shown().count !== undefined);
  assert.deepEqual([...pages.shown().failed], [1]);
});

void test("a phone shows twenty pages and says that there are more", LIMIT, async () => {
  const { pages, answers } = pagesHere();
  pages.want([1]);
  await answers(1, 1, done(picture(31)));
  await until(() => pages.shown().pictures.get(1));
  assert.deepEqual([pages.shown().count, pages.shown().more], [20, true]);
});

void test(
  "the pages of a CV as it is saved are asked for by the CV and its file",
  LIMIT,
  async () => {
    const heard: unknown[] = [];
    const pages = new CvPages(
      (name, input) => {
        heard.push([name, input]);
        return Promise.resolve({ state: "done", value: "gone" });
      },
      { id: "4", own: true },
    );
    pages.want([1]);
    await until(() => pages.shown().none === "gone");
    assert.deepEqual(heard, [["cvPicture", { id: "4", own: true, page: 1 }]]);
  },
);

void test("pages of two versions of a CV never stand in one view", LIMIT, async () => {
  const [first, second] = ["a".repeat(64), "b".repeat(64)];
  const answers = [
    { ...picture(2), mark: first, jpeg: "ONE" },
    { ...picture(3), mark: second, jpeg: "NEW2" },
  ];
  const third = Promise.withResolvers<CallEnd>();
  const asked: number[] = [];
  const pages = new CvPages(
    (_name, input) => {
      asked.push(Number(Object(input).page));
      if (asked.length === 3) return third.promise;
      return Promise.resolve({ state: "done", value: answers.shift() ?? "gone" });
    },
    { id: "4", own: true },
  );
  pages.want([1, 2]);
  await until(() => asked.length === 3);
  assert.deepEqual([...pages.shown().pictures.keys()], [2]);
  assert.equal(pages.shown().pictures.get(2)?.jpeg, "NEW2");
  third.resolve({ state: "done", value: { ...picture(3), mark: second, jpeg: "NEW1" } });
  await until(() => pages.shown().pictures.size === 2 && asked.length === 3);
  assert.deepEqual(asked, [1, 2, 1]);
  const { pictures, count } = pages.shown();
  assert.deepEqual([pictures.get(1)?.jpeg, pictures.get(2)?.jpeg, count], ["NEW1", "NEW2", 3]);
});

void test(
  "a page that is not there any more has the pages read anew from the first",
  LIMIT,
  async () => {
    const mark = "a".repeat(64);
    const answers = [
      { ...picture(2), mark, jpeg: "OLD" },
      "noPage",
      { ...picture(1), mark: "b".repeat(64), jpeg: "NEW" },
    ];
    const asked: number[] = [];
    const pages = new CvPages(
      (_name, input) => {
        asked.push(Number(Object(input).page));
        return Promise.resolve({ state: "done", value: answers.shift() ?? "gone" });
      },
      { id: "4", own: false },
    );
    pages.want([1, 2]);
    await until(() => asked.length === 3 && pages.shown().pictures.get(1)?.jpeg === "NEW");
    assert.deepEqual(asked, [1, 2, 1]);
    const { count, none, failed } = pages.shown();
    assert.deepEqual([count, none, failed.size], [1, undefined, 0]);
  },
);

void test(
  "a first page that is not there did not come, and is not asked for without end",
  LIMIT,
  async () => {
    let asked = 0;
    const pages = new CvPages(
      () => {
        asked += 1;
        return Promise.resolve({ state: "done", value: "noPage" });
      },
      { id: "4", own: false },
    );
    pages.want([1]);
    await until(() => pages.shown().failed.has(1));
    assert.equal(asked, 1);
  },
);
