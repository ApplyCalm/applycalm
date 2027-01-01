// What the page asks the person beside its picture: a list to choose from, and a message of its own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LIMIT } from "../phone-here.ts";
import { hears, holds, names, OTHER, pictures, says, TAB, taps, watching } from "./page-here.ts";

const options = [
  { label: "Cairo", disabled: false },
  { label: "Osaka", disabled: false, group: "Japan" },
];
const list = { id: 3, options, chosen: 0, cut: false };
const box = { id: 2, kind: "confirm", message: "Leave this page?" } as const;

void test("a list the person opened shows until they choose, and the choice goes once", LIMIT, () =>
  watching(async (now) => {
    const { guest, page, shown } = now;
    await holds(guest, true);
    await pictures(now, guest);
    await guest.end.send({ type: "choices", tab: 5, list });
    assert.deepEqual((await shown((one) => one.list !== undefined)).list, list);
    page.picks(1);
    page.picks(0);
    assert.equal(page.shown().list, undefined);
    const choice = await hears(guest, "choose");
    assert.deepEqual([choice.tab, choice.list, choice.option], [5, 3, 1]);
    await guest.end.send({ type: "choices", tab: 5, list: null });
    await says(guest, choice, "gone");
    await shown(({ told }) => told === "listGone");
    // Closing it chooses nothing.
    await guest.end.send({ type: "choices", tab: 5, list: { ...list, id: 4 } });
    await shown((one) => one.list?.id === 4);
    page.picks(undefined);
    assert.equal(page.shown().list, undefined);
    await guest.end.send({ type: "choices", tab: 5, list: { ...list, id: 5 } });
    await shown((one) => one.list?.id === 5);
    await holds(guest, false);
    await shown(({ yours }) => !yours);
    assert.equal(page.shown().list, undefined);
    assert.equal(guest.heard.filter(({ type }) => type === "choose").length, 1);
  }),
);

void test(
  "a page's message shows until it is answered, though the tap that opened it waits",
  LIMIT,
  () =>
    watching(async (now) => {
      const { guest, page, shown } = now;
      await holds(guest, true);
      await pictures(now, guest);
      await shown(({ yours }) => yours);
      taps(now, 10, 10);
      const tap = await hears(guest, "tap");
      await guest.end.send({ type: "box", tab: 5, box });
      await shown((one) => one.box?.message === box.message);
      page.answers(true);
      page.answers(false);
      assert.equal(page.shown().answering, true);
      const answer = await hears(guest, "answerBox");
      assert.deepEqual([answer.tab, answer.box, answer.ok], [5, 2, true]);
      await guest.end.send({ type: "box", tab: 5, box: null });
      await says(guest, answer);
      await says(guest, tap);
      await shown((one) => one.box === undefined && !one.answering);
      assert.equal(guest.heard.filter(({ type }) => type === "answerBox").length, 1);
      assert.equal(page.shown().told, undefined);
    }),
);

void test(
  "an answer that did not go in can be given again, and one someone gave is over",
  LIMIT,
  () =>
    watching(async (now) => {
      const { guest, page, shown } = now;
      await holds(guest, true);
      await guest.end.send({ type: "box", tab: 5, box });
      await shown((one) => one.box !== undefined);
      page.answers(false);
      await says(guest, await hears(guest, "answerBox"), "noControl");
      await shown(({ answering, told }) => !answering && told === "takeFirst");
      assert.equal(page.shown().box?.id, 2);
      page.answers(false);
      await says(guest, await hears(guest, "answerBox", 2), "gone");
      await shown(({ answering }) => !answering);
      assert.equal(page.shown().told, "takeFirst");
      // Another tab has neither.
      await names(guest, 6, TAB, OTHER);
      await shown(({ tab }) => tab?.id === 6);
      assert.equal(page.shown().box, undefined);
    }),
);

void test(
  "a lost connection closes both, and says that the choice may not have gone in",
  LIMIT,
  () =>
    watching(async ({ guest, page, shown }) => {
      await holds(guest, true);
      await guest.end.send({ type: "box", tab: 5, box });
      await guest.end.send({ type: "choices", tab: 5, list });
      await shown((one) => one.list !== undefined);
      page.picks(1);
      await hears(guest, "choose");
      guest.end.end();
      const { box: message } = await shown(({ told }) => told === "lost");
      assert.equal(message, undefined);
    }),
);

void test("a lost connection closes a list the person has not chosen from", LIMIT, () =>
  watching(async ({ guest, page, shown }) => {
    await holds(guest, true);
    await guest.end.send({ type: "choices", tab: 5, list });
    await shown((one) => one.list !== undefined);
    guest.end.end();
    await shown(({ yours }) => !yours);
    assert.equal(page.shown().list, undefined);
  }),
);
