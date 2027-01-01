// A computer's own keyboard on the page of another one, whose keys come before any field asks for them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { START } from "../../../src/phone-side/live/typed.ts";
import { LIMIT } from "../phone-here.ts";
import {
  hears,
  holds,
  onField,
  pictures,
  says,
  taps,
  type Watching,
  watching,
} from "./page-here.ts";
import { takes, typed } from "./typing-here.ts";

/** The person has the page before them on a computer, and holds the tab. */
const atKeys = (body: (now: Watching) => Promise<void>) =>
  watching(async (now) => {
    await holds(now.guest, true);
    await pictures(now, now.guest);
    await now.shown(({ yours }) => yours);
    await body(now);
  }, true);

void test("what the person types right after a click waits for the field they clicked", LIMIT, () =>
  atKeys(async (now) => {
    const { guest, page } = now;
    taps(now, 100, 500);
    assert.equal(page.shown().typing, START);
    page.types(`${START}Noor`);
    page.keys("Tab");
    page.types(`${START}a`);
    await says(guest, await hears(guest, "tap"));
    await takes(guest, true);
    await says(guest, await hears(guest, "text"));
    await says(guest, await hears(guest, "key"));
    await says(guest, await hears(guest, "text", 2));
    assert.deepEqual(typed(guest), ["<tap>", "Noor", "<Tab>", "a"]);
  }),
);

void test(
  "a click on no field takes the text field away, and says that letters went nowhere",
  LIMIT,
  () =>
    atKeys(async (now) => {
      const { guest, page, shown } = now;
      taps(now, 100, 500);
      await says(guest, await hears(guest, "tap"));
      await takes(guest, false);
      await shown(({ typing }) => typing === undefined);
      assert.equal(page.shown().told, undefined);
      await pictures(now, guest, { number: 2 });
      taps(now, 100, 500);
      page.types(`${START}Noor`);
      await says(guest, await hears(guest, "tap", 2));
      await takes(guest, false);
      await shown(({ told }) => told === "cut");
      assert.deepEqual(typed(guest), ["<tap>", "<tap>"]);
    }),
);

void test("a key of a computer's keyboard reaches a page whose focus takes no text", LIMIT, () =>
  onField(async (now) => {
    const { guest, page, shown } = now;
    page.types(`${START}Noor`);
    page.keys("Tab");
    await says(guest, await hears(guest, "text"));
    await says(guest, await hears(guest, "key"));
    // The focus went on to a button.
    await takes(guest, false);
    await shown(({ typing }) => typing === undefined);
    // A phone's Return can come as its keyboard closes, and must press no button.
    page.presses("Enter");
    page.keys("Tab");
    await says(guest, await hears(guest, "key", 2));
    await takes(guest, true);
    await shown(({ typing }) => typing !== undefined);
    page.types(`${START}a`);
    await hears(guest, "text", 2);
    assert.deepEqual(typed(guest), ["<tap>", "Noor", "<Tab>", "<Tab>", "a"]);
  }),
);

void test("a key goes nowhere while someone else holds the page", LIMIT, () =>
  onField(async (now) => {
    const { guest, page, shown } = now;
    await holds(guest, false);
    await shown(({ yours }) => !yours);
    page.keys("Tab");
    assert.equal(page.shown().told, "takeFirst");
    assert.deepEqual(typed(guest), ["<tap>"]);
  }),
);

void test(
  "a click takes away what was said of the one before, but not that letters are missing",
  LIMIT,
  () =>
    atKeys(async (now) => {
      const { guest, page, shown } = now;
      taps(now, 100, 500);
      await says(guest, await hears(guest, "tap"), "oldPicture");
      await shown(({ told }) => told === "missed");
      taps(now, 100, 500);
      assert.equal(page.shown().told, undefined);
      page.types(`${START}Noor`);
      await says(guest, await hears(guest, "tap", 2));
      await takes(guest, false);
      await shown(({ told }) => told === "cut");
      taps(now, 100, 500);
      assert.equal(page.shown().told, "cut");
    }),
);

/** The computer's late word on a click whose picture it had sent since. */
const wentIn = (guest: Watching["guest"], { id }: { readonly id: number }) => says(guest, { id });

void test("a click and a key that come before the word of the last click still go in", LIMIT, () =>
  atKeys(async (now) => {
    const { guest, page, shown } = now;
    taps(now, 100, 500);
    const first = await hears(guest, "tap");
    await pictures(now, guest, { number: 2 });
    taps(now, 100, 200);
    page.types(`${START}Noor`);
    await wentIn(guest, first);
    // The first click was on a button, whose page answers late.
    await takes(guest, false);
    await wentIn(guest, await hears(guest, "tap", 2));
    assert.equal(page.shown().told, undefined);
    page.keys("Tab");
    await takes(guest, false);
    await says(guest, await hears(guest, "key"));
    await takes(guest, false);
    const { told } = await shown(({ typing }) => typing === undefined);
    // Only the letters had no place to go.
    assert.equal(told, "cut");
    assert.deepEqual(typed(guest), ["<tap>", "<tap>", "<Tab>"]);
  }),
);

void test("letters typed after a second click go into the field it was on", LIMIT, () =>
  atKeys(async (now) => {
    const { guest, page } = now;
    taps(now, 100, 500);
    const first = await hears(guest, "tap");
    await pictures(now, guest, { number: 2 });
    taps(now, 100, 200);
    page.types(`${START}Noor`);
    await wentIn(guest, first);
    await takes(guest, false);
    await wentIn(guest, await hears(guest, "tap", 2));
    await takes(guest, true);
    await hears(guest, "text");
    assert.equal(page.shown().told, undefined);
    assert.deepEqual(typed(guest), ["<tap>", "<tap>", "Noor"]);
  }),
);

void test("letters with no place to go are told of, also once a later click went in", LIMIT, () =>
  atKeys(async (now) => {
    const { guest, page, shown } = now;
    taps(now, 100, 500);
    page.types(`${START}Noor`);
    const first = await hears(guest, "tap");
    await pictures(now, guest, { number: 2 });
    taps(now, 100, 200);
    await wentIn(guest, first);
    await takes(guest, false);
    await wentIn(guest, await hears(guest, "tap", 2));
    await takes(guest, false);
    await shown(({ typing }) => typing === undefined);
    assert.equal(page.shown().told, "cut");
    assert.deepEqual(typed(guest), ["<tap>", "<tap>"]);
  }),
);

void test(
  "a page's message that takes the focus is no reason to say that letters are missing",
  LIMIT,
  () =>
    atKeys(async (now) => {
      const { guest, page } = now;
      taps(now, 100, 500);
      // The message opens over the page before the computer's word on the click that opened it.
      page.stopsTyping();
      await says(guest, await hears(guest, "tap"));
      await takes(guest, false);
      await pictures(now, guest, { number: 2 });
      assert.equal(page.shown().told, undefined);
    }),
);

void test(
  "letters typed after two quick Tabs go into the field the second one leads to",
  LIMIT,
  () =>
    atKeys(async (now) => {
      const { guest, page, shown } = now;
      page.keys("Tab");
      page.keys("Tab");
      page.types(`${START}Noor`);
      await says(guest, await hears(guest, "key"));
      await hears(guest, "key", 2);
      // The word of the box to tick that the first Tab led to comes after the second one went out.
      await takes(guest, false);
      await says(guest, await hears(guest, "key", 2));
      await takes(guest, true);
      await says(guest, await hears(guest, "text"));
      await shown(({ typing }) => typing === `${START}Noor`);
      assert.equal(page.shown().told, undefined);
      assert.deepEqual(typed(guest), ["<Tab>", "<Tab>", "Noor"]);
    }),
);

void test("after a click that missed, Enter does not press what had the focus before", LIMIT, () =>
  atKeys(async (now) => {
    const { guest, page, shown } = now;
    taps(now, 100, 500);
    await says(guest, await hears(guest, "tap"));
    await takes(guest, true);
    await pictures(now, guest, { number: 2 });
    taps(now, 100, 200);
    await says(guest, await hears(guest, "tap", 2), "oldPicture");
    await shown(({ told }) => told === "missed");
    page.keys("Enter");
    assert.equal(page.shown().told, "missed");
    // Tab shows where it leads to, and the next click goes in.
    page.keys("Tab");
    await says(guest, await hears(guest, "key"));
    page.keys("Enter");
    await says(guest, await hears(guest, "key", 2));
    taps(now, 100, 200);
    await says(guest, await hears(guest, "tap", 3), "unheard");
    await shown(({ told }) => told === "unheard");
    page.keys("Enter");
    assert.equal(page.shown().told, "unheard");
    taps(now, 100, 200);
    await wentIn(guest, await hears(guest, "tap", 4));
    page.keys("Enter");
    await takes(guest, false);
    await hears(guest, "key", 3);
    assert.deepEqual(typed(guest).slice(2), ["<Tab>", "<Enter>", "<tap>", "<tap>", "<Enter>"]);
  }),
);
