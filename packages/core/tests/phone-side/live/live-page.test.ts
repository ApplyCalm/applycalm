// An application's page on the phone: what it watches, which picture is before the person, who
// holds the tab, and what became of a tap. The connection is the real one.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Became } from "../../../src/phone-link/live-tab.ts";
import type { Told } from "../../../src/phone-side/live/page-shown.ts";
import { connection, LIMIT, nextCall } from "../phone-here.ts";
import { until } from "../test-computer.ts";
import {
  drags,
  hears,
  holds,
  names,
  OTHER,
  pictures,
  SIZE,
  TAB,
  taps,
  watching,
} from "./page-here.ts";

void test("the phone watches the tab on show, and asks for a picture once it drew one", LIMIT, () =>
  watching(async (now) => {
    const { guest, page, shown } = now;
    assert.deepEqual(await hears(guest, "watch"), { type: "watch", tab: 5, ...SIZE });
    assert.equal(page.shown().tab?.address, TAB.address);
    assert.equal(page.shown().bar?.canGoBack, true);
    await pictures(now, guest);
    assert.deepEqual(await hears(guest, "seen"), { type: "seen", picture: 1 });
    const first = page.shown().drawn;
    assert.equal(first?.picture.number, 1);
    // The one before stays until the next is drawn.
    await guest.end.send({ ...first.picture, number: 2 });
    const { coming, drawn } = await shown((one) => one.coming !== undefined);
    assert.deepEqual([drawn?.picture.number, coming?.picture.number], [1, 2]);
    page.drew(coming?.key ?? 0, true);
    assert.equal(page.shown().drawn?.picture.number, 1);
    await hears(guest, "seen", 2);
  }),
);

void test(
  "a tap goes in on the picture the person saw, and is over once it reached the page",
  LIMIT,
  () =>
    watching(async (now) => {
      const { guest, page, shown } = now;
      await holds(guest, true);
      await pictures(now, guest, { width: 780, height: 1200 });
      await shown(({ yours }) => yours);
      taps(now, 100, 50);
      const tap = await hears(guest, "tap");
      assert.deepEqual([tap.tab, tap.picture, tap.x, tap.y], [5, 1, 200, 100]);
      await guest.end.send({ type: "input", id: tap.id, became: "sent" });
      await guest.end.send({ type: "field", tab: 5, takesText: false });
      await holds(guest, false);
      await shown(({ yours }) => !yours);
      assert.equal(page.shown().told, "taken");
    }),
);

const LINES: readonly (readonly [Became, Told])[] = [
  ["took", "took"],
  ["oldPicture", "missed"],
  ["notReady", "missed"],
  ["unheard", "unheard"],
  ["noControl", "takeFirst"],
];
// The line under the page gives the page its room, so one that went as the finger lifted would make
// the page another size before the tap got there.
void test(
  "the person reads why a tap did not go in, until the next one has its answer",
  LIMIT,
  () =>
    watching(async (now) => {
      const { guest, page, shown } = now;
      await hears(guest, "watch");
      await pictures(now, guest);
      for (const [index, [became, told]] of LINES.entries()) {
        const before = page.shown().told;
        taps(now, 10, 10);
        assert.equal(page.shown().told, before);
        const { id } = await hears(guest, "tap", index + 1);
        await guest.end.send({ type: "input", id, became });
        await shown((one) => one.told === told);
      }
      taps(now, 10, 10);
      const { id } = await hears(guest, "tap", LINES.length + 1);
      await guest.end.send({ type: "input", id, became: "sent" });
      await shown((one) => one.told === undefined);
      // Nothing sent any of them again.
      assert.equal(guest.heard.filter(({ type }) => type === "tap").length, LINES.length + 1);
    }),
);

void test("a drag scrolls one message at a time, each with all since the one before", LIMIT, () =>
  watching(async (now) => {
    const { guest, page, shown } = now;
    await holds(guest, true);
    await pictures(now, guest);
    await shown(({ yours }) => yours);
    drags(now, 30);
    const first = await hears(guest, "scroll");
    assert.deepEqual([first.picture, first.x, first.y, first.byX, first.byY], [1, 100, 300, 0, 30]);
    // The next picture of the page came, and the drag goes on, on it.
    await pictures(now, guest, { number: 2 });
    page.fingers.touches([{ id: 1, x: 100, y: 260.5 }], 20);
    page.fingers.touches([{ id: 1, x: 100, y: 250 }], 30);
    await guest.end.send({ type: "input", id: first.id, became: "sent" });
    const second = await hears(guest, "scroll", 2);
    assert.deepEqual([second.picture, second.byY], [2, 20]);
    // The page moved on, so the rest of the drag goes nowhere.
    page.fingers.touches([{ id: 1, x: 100, y: 200 }], 40);
    page.fingers.touches([], 500);
    await guest.end.send({ type: "input", id: second.id, became: "oldPicture" });
    taps(now, 1, 1);
    await hears(guest, "tap");
    assert.equal(guest.heard.filter(({ type }) => type === "scroll").length, 2);
  }),
);

void test("what the first tap did is said until the person scrolls on", LIMIT, () =>
  watching(async (now) => {
    const { guest, page, shown } = now;
    await pictures(now, guest);
    taps(now, 100, 300);
    const { id } = await hears(guest, "tap");
    await holds(guest, true);
    await guest.end.send({ type: "input", id, became: "took" });
    await shown(({ told, yours }) => told === "took" && yours);
    drags(now, 40);
    assert.equal(page.shown().told, undefined);
    await hears(guest, "scroll");
  }),
);

void test("a person who does not hold the tab reads that scrolling needs it", LIMIT, () =>
  watching(async (now) => {
    const { guest, page } = now;
    await pictures(now, guest);
    drags(now, 40);
    assert.equal(page.shown().told, "takeFirst");
    void page.takeControl();
    assert.deepEqual([page.shown().asking, page.shown().told], ["takeControl", undefined]);
    const call = await hears(guest, "call");
    assert.deepEqual([call.name, call.input], ["takeControl", { tab: 5 }]);
    assert.ok(!guest.heard.some(({ type }) => type === "scroll"));
  }),
);

void test("a person who gives the tab back is not told that someone took it", LIMIT, () =>
  watching(async (now) => {
    const { guest, page, shown } = now;
    await holds(guest, true);
    await shown(({ yours }) => yours);
    const over = page.handBack();
    const call = await hears(guest, "call");
    assert.deepEqual([call.name, call.input], ["handBack", { tab: 5, application: "7" }]);
    await holds(guest, false);
    await guest.end.send({ type: "answer", id: call.id, done: true });
    await over;
    assert.deepEqual(
      [page.shown().yours, page.shown().told, page.shown().asking],
      [false, undefined, undefined],
    );
    const refused = page.reload();
    const next = await hears(guest, "call", 2);
    await guest.end.send({ type: "answer", id: next.id, done: false });
    await refused;
    assert.equal(page.shown().told, "refused");
  }),
);

void test("Send it sends the form the computer holds once, and says what became of it", LIMIT, () =>
  watching(async ({ guest, page, shown }) => {
    await holds(guest, true);
    await shown(({ yours }) => yours);
    const sent = page.sendsForm("4f0c");
    void page.sendsForm("4f0c");
    const call = await hears(guest, "call");
    assert.deepEqual([call.name, call.input], ["sendHeldForm", { application: "7", form: "4f0c" }]);
    assert.deepEqual([page.shown().asking, page.shown().told], ["sendHeldForm", undefined]);
    assert.equal(page.shown().sent, undefined);
    await guest.end.send({ type: "answer", id: call.id, done: true });
    await sent;
    assert.deepEqual([page.shown().asking, page.shown().told], [undefined, "formSent"]);
    assert.equal(page.shown().sent, "4f0c");
    const again = page.sendsForm("5a1d");
    const next = await hears(guest, "call", 2);
    await guest.end.send({ type: "answer", id: next.id, done: false });
    await again;
    assert.deepEqual([page.shown().told, page.shown().sent], ["refused", "4f0c"]);
    assert.equal(guest.heard.filter(({ type }) => type === "call").length, 2);
  }),
);

void test(
  "the picture of a lost connection is old and takes no tap, until a new one is drawn",
  LIMIT,
  () =>
    watching(async (now) => {
      const { at, guest, page, shown } = now;
      await holds(guest, true);
      await pictures(now, guest);
      await shown(({ yours }) => yours);
      taps(now, 10, 10);
      await hears(guest, "tap");
      guest.end.end();
      await shown(({ old }) => old);
      const { told, yours, drawn } = page.shown();
      assert.deepEqual([told, yours, drawn?.picture.number], ["lost", false, 1]);
      await nextCall(at.clock);
      const again = await at.computer.guest(2);
      await again.end.allow(at.computer.place);
      await connection(at.link, "open");
      await names(again, 5, TAB);
      await hears(again, "watch");
      taps(now, 20, 20);
      await pictures(now, again);
      assert.equal(page.shown().old, false);
      taps(now, 30, 30);
      const tap = await hears(again, "tap");
      assert.equal(tap.x, 30);
    }),
);

void test("the phone follows a page to the tab it opened, and a person can go back", LIMIT, () =>
  watching(async (now) => {
    const { guest, page, shown } = now;
    await holds(guest, true);
    await pictures(now, guest);
    await names(guest, 6, TAB, OTHER);
    await shown(({ tab }) => tab?.id === 6);
    assert.deepEqual([page.shown().drawn, page.shown().yours], [undefined, false]);
    await hears(guest, "watch", 2);
    page.choose(5);
    const third = await hears(guest, "watch", 3);
    assert.equal(third.tab, 5);
    // The one on show on the computer is the other, so this says nothing of Back and Forward.
    assert.equal(page.shown().bar, undefined);
    // It stays where the person went, for as long as that tab is there.
    await names(guest, 6, { ...TAB, title: "Next step" }, OTHER);
    await shown(({ tab }) => tab?.title === "Next step");
    assert.equal(page.shown().tab?.id, 5);
    await guest.end.send({ type: "unwatched", tab: 5 });
    await names(guest, 6, OTHER);
    await shown(({ tab }) => tab?.id === 6);
    await names(guest, 9);
    await shown(({ tab }) => tab === undefined);
    // The person reads that the page went, and not that none was opened yet.
    assert.deepEqual([page.shown().tabs, page.shown().gone], [[], true]);
    await names(guest, 5, TAB);
    await shown(({ tab, gone }) => tab?.id === 5 && !gone);
  }),
);

void test("a person who holds a tab stays on it while another known one comes on show", LIMIT, () =>
  watching(async (now) => {
    const { guest, page, shown } = now;
    await names(guest, 5, TAB, OTHER);
    await shown(({ tabs }) => tabs?.length === 2);
    await holds(guest, true);
    await shown(({ yours }) => yours);
    await names(guest, 6, TAB, OTHER);
    await shown(({ bar }) => bar === undefined);
    assert.equal(page.shown().tab?.id, 5);
  }),
);

void test("leaving the page ends the watching at once and forgets what it showed", LIMIT, () =>
  watching(async (now) => {
    const { at, guest, page } = now;
    await holds(guest, true);
    await pictures(now, guest);
    drags(now, 40);
    page.watched(false);
    await hears(guest, "unwatch");
    const { drawn, coming, yours, tab, told } = page.shown();
    assert.deepEqual(
      [drawn, coming, yours, tab, told],
      [undefined, undefined, false, undefined, undefined],
    );
    const watches = () => guest.heard.filter(({ type }) => type === "watch").length;
    const before = watches();
    await names(guest, 5, TAB, OTHER);
    page.sized({ width: 390, height: 500 });
    at.link.tell({ type: "seen", picture: 9 });
    await until(() => guest.heard.some((one) => one.type === "seen" && one.picture === 9));
    assert.equal(watches(), before);
    page.watched(true);
    await until(() => watches() === before + 1);
  }),
);

void test("a picture keeps the address its page had, whatever the tab goes on to", LIMIT, () =>
  watching(async (now) => {
    const { page, guest, shown } = now;
    await pictures(now, guest);
    assert.equal(page.shown().drawn?.address, TAB.address);
    await names(guest, 5, { ...TAB, address: "https://elsewhere.example/" });
    const next = await shown(({ tab }) => tab?.address === "https://elsewhere.example/");
    assert.equal(next.drawn?.address, TAB.address);
    // One more of the page before was still on its way.
    await pictures(now, guest, { number: 2 });
    assert.equal(page.shown().drawn?.address, TAB.address);
    await pictures(now, guest, { number: 3, document: 2 });
    assert.equal(page.shown().drawn?.address, "https://elsewhere.example/");
  }),
);

const choices: readonly ("fill" | "applied")[] = ["fill", "applied"];
for (const accepted of choices)
  void test(`Cancel keeps the tab. Only the fresh question gets ${accepted}.`, LIMIT, () =>
    watching(async ({ guest, page, shown }) => {
      await holds(guest, true);
      await shown(({ yours }) => yours);
      const answers: readonly ("cancel" | "applied" | "fill")[] = ["cancel", accepted];
      for (const [at, answer] of answers.entries()) {
        const open = page.handBack();
        const ask = await hears(guest, "call", at * 2 + 1);
        const question = `sent-${at}`;
        await guest.end.send({ type: "answer", id: ask.id, done: true, value: { question } });
        await open;
        assert.equal(page.shown().yours, true);
        assert.equal(page.shown().question, question);
        const done = page.answerHandBack(answer);
        const call = await hears(guest, "call", at * 2 + 2);
        assert.deepEqual(call.input, { tab: 5, application: "7", choice: { question, answer } });
        if (answer !== "cancel") await holds(guest, false);
        await guest.end.send({ type: "answer", id: call.id, done: true });
        await done;
        assert.deepEqual(
          [page.shown().question, page.shown().yours, page.shown().told],
          [undefined, answer === "cancel", undefined],
        );
      }
    }),
  );

void test(
  "losing the tab closes the Hand back question, even before its answer arrives",
  LIMIT,
  () =>
    watching(async ({ guest, page, shown }) => {
      await holds(guest, true);
      await shown(({ yours }) => yours);
      const over = page.handBack();
      const call = await hears(guest, "call");
      await holds(guest, false);
      await shown(({ yours }) => !yours);
      await guest.end.send({
        type: "answer",
        id: call.id,
        done: true,
        value: { question: "late" },
      });
      await over;
      assert.equal(page.shown().question, undefined);
      await page.answerHandBack("applied");
      assert.equal(guest.heard.filter(({ type }) => type === "call").length, 1);
    }),
);

void test(
  "a new document or a changed receipt closes the question and leaves control here",
  LIMIT,
  () =>
    watching(async (now) => {
      const { guest, page, shown } = now;
      await holds(guest, true);
      await pictures(now, guest);
      await shown(({ yours }) => yours);
      const open = page.handBack();
      const ask = await hears(guest, "call");
      await guest.end.send({ type: "answer", id: ask.id, done: true, value: { question: "sent" } });
      await open;
      assert.equal(page.shown().question, "sent");
      await pictures(now, guest, { number: 2, document: 2 });
      assert.deepEqual([page.shown().question, page.shown().told], [undefined, "formChanged"]);
      await page.answerHandBack("fill", "sent");
      const again = page.handBack();
      const fresh = await hears(guest, "call", 2);
      assert.deepEqual(fresh.input, { tab: 5, application: "7" });
      await guest.end.send({ type: "answer", id: fresh.id, done: true, value: "changed" });
      await again;
      assert.deepEqual(
        [page.shown().question, page.shown().told, page.shown().yours],
        [undefined, "formChanged", true],
      );
    }),
);
