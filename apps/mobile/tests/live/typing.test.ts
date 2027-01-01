// What the person types with the phone's keyboard, on its way to the page, on the real connection.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SETTLES_MS } from "../../src/live/live-page.ts";
import { START } from "../../src/live/typed.ts";
import {
  connection,
  LIMIT,
  nextCall,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import type { Guest } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import {
  hears,
  holds,
  names,
  onField,
  pictures,
  says,
  TAB,
  taps,
  type Watching,
} from "./page-here.ts";

/** What went into the page, in its order. */
const typed = ({ heard }: Guest) =>
  heard.flatMap((one) => {
    if (one.type === "text") return [one.text];
    if (one.type === "key") return [`<${one.key}>`];
    return one.type === "tap" ? ["<tap>"] : [];
  });

const takes = (guest: Guest, takesText: boolean) =>
  guest.end.send({ type: "field", tab: 5, takesText });

/** The person taps a field on a new picture, and its keyboard opens. */
async function opens(now: Watching, number: number, tap: number): Promise<void> {
  const { guest, shown } = now;
  await pictures(now, guest, { number });
  taps(now, 100, 500);
  await says(guest, await hears(guest, "tap", tap));
  await takes(guest, true);
  await shown(({ typing }) => typing !== undefined);
}

void test(
  "a text goes in while the one before is on its way only once that one has its answer",
  LIMIT,
  () =>
    onField(async (now) => {
      const { guest, page } = now;
      page.types(`${START}N`);
      const first = await hears(guest, "text");
      assert.deepEqual([first.tab, first.picture, first.text], [5, 1, "N"]);
      page.types(`${START}No`);
      page.types(`${START}Nou`);
      await pictures(now, guest, { number: 2 });
      await says(guest, first);
      const second = await hears(guest, "text", 2);
      // It names the newest picture the person saw.
      assert.deepEqual([second.picture, second.text], [2, "ou"]);
      page.types(`${START}Nour`);
      page.types(`${START}Noor`);
      await says(guest, second);
      const back = await hears(guest, "key");
      assert.equal(back.key, "Backspace");
      const third = await hears(guest, "text", 3);
      assert.deepEqual(typed(guest), ["<tap>", "N", "ou", "<Backspace>", "or"]);
      await says(guest, back);
      await says(guest, third);
    }),
);

void test("a field the person emptied in one go loses all they typed, and no more", LIMIT, () =>
  onField(async ({ guest, page }) => {
    page.types(`${START}Noor`);
    await says(guest, await hears(guest, "text"));
    page.types("");
    assert.equal(page.shown().typing, START);
    for (const count of [1, 2, 3, 4]) await says(guest, await hears(guest, "key", count));
    // With nothing typed before it, Backspace takes what the page's own field held.
    page.types("");
    assert.equal(page.shown().typing, START);
    await says(guest, await hears(guest, "key", 5));
    assert.deepEqual(typed(guest), ["<tap>", "Noor", ...Array<string>(5).fill("<Backspace>")]);
  }),
);

void test("a key goes in after what was typed before it, and what follows begins anew", LIMIT, () =>
  onField(async (now) => {
    const { guest, page } = now;
    page.types(`${START}Cairo`);
    page.presses("Tab");
    page.types(`${START}12`);
    page.types(`${START}12\t`);
    page.presses("Enter");
    await says(guest, await hears(guest, "text"));
    await says(guest, await hears(guest, "key"));
    await says(guest, await hears(guest, "text", 2));
    await says(guest, await hears(guest, "key", 2));
    await says(guest, await hears(guest, "key", 3));
    assert.deepEqual(typed(guest), ["<tap>", "Cairo", "<Tab>", "12", "<Tab>", "<Enter>"]);
    assert.equal(page.shown().typing, START);
  }),
);

void test(
  "a long correction goes in part after part, also once the keyboard is closed",
  LIMIT,
  () =>
    onField(async (now) => {
      const { guest, page } = now;
      page.types(`${START}${"a".repeat(60)}`);
      await says(guest, await hears(guest, "text"));
      page.types(`${START}Cairo`);
      page.stopsTyping();
      await pictures(now, guest, { number: 2 });
      taps(now, 100, 100);
      const keys = () => guest.heard.filter(({ type }) => type === "key").length;
      for (let count = 1; count <= 60; count += 1) {
        const key = await hears(guest, "key", count);
        // The computer keeps 32 waiting at most.
        assert.ok(keys() - count < 32);
        await says(guest, key);
      }
      assert.equal(guest.heard.filter(({ type }) => type === "tap").length, 1);
      await says(guest, await hears(guest, "text", 2));
      await hears(guest, "tap", 2);
      assert.deepEqual(typed(guest).slice(-3), ["<Backspace>", "Cairo", "<tap>"]);
      assert.equal(page.shown().typing, undefined);
    }),
);

void test("a tap elsewhere goes in behind what was typed, and holds what comes after", LIMIT, () =>
  onField(async (now) => {
    const { guest, page, shown } = now;
    page.types(`${START}a`);
    page.types(`${START}ab`);
    await says(guest, await hears(guest, "text"));
    await says(guest, await hears(guest, "text", 2));
    page.types(`${START}abc`);
    taps(now, 100, 100);
    assert.equal(page.shown().typing, START);
    page.types(`${START}d`);
    await says(guest, await hears(guest, "text", 3));
    const tap = await hears(guest, "tap", 2);
    assert.deepEqual(typed(guest), ["<tap>", "a", "b", "c", "<tap>"]);
    // The letters after the picture under the finger may have moved the page.
    await says(guest, tap);
    await shown(({ told, typing }) => told === "missed" && typing === undefined);
    await opens(now, 2, 3);
    page.types(`${START}e`);
    await says(guest, await hears(guest, "text", 4));
    // What was typed for the place that was tapped went nowhere.
    assert.deepEqual(typed(guest).slice(-3), ["<tap>", "<tap>", "e"]);
  }),
);

void test("what is typed after a tap goes into the field it led to", LIMIT, () =>
  onField(async (now) => {
    const { guest, page, shown } = now;
    page.presses("Tab");
    const tab = await hears(guest, "key");
    await pictures(now, guest, { number: 2 });
    taps(now, 100, 100);
    page.types(`${START}x`);
    await says(guest, tab);
    const tap = await hears(guest, "tap", 2);
    // The key's own word of the field comes late, and is none of the tap's.
    await takes(guest, true);
    await pictures(now, guest, { number: 3 });
    assert.deepEqual(typed(guest), ["<tap>", "<Tab>", "<tap>"]);
    await guest.end.send({ type: "input", id: tap.id, became: "sent" });
    await takes(guest, true);
    await says(guest, await hears(guest, "text"));
    await pictures(now, guest, { number: 4 });
    taps(now, 10, 10);
    page.types(`${START}y`);
    await says(guest, await hears(guest, "tap", 3));
    await takes(guest, false);
    await shown(({ told, typing }) => told === "cut" && typing === undefined);
    assert.deepEqual(typed(guest).slice(-2), ["x", "<tap>"]);
  }),
);

void test("the keyboard's end sends what was typed, and only a tap opens it again", LIMIT, () =>
  onField(async (now) => {
    const { guest, page, shown } = now;
    page.types(`${START}c`);
    page.types("");
    page.types("");
    page.stopsTyping();
    assert.equal(page.shown().typing, undefined);
    await says(guest, await hears(guest, "text"));
    for (const count of [1, 2]) {
      await says(guest, await hears(guest, "key", count));
      // The computer says after each key whether the field takes text.
      await takes(guest, true);
    }
    await pictures(now, guest, { number: 2 });
    assert.equal(page.shown().typing, undefined);
    page.types(`${START}d`);
    assert.deepEqual(typed(guest), ["<tap>", "c", "<Backspace>", "<Backspace>"]);
    await guest.end.send({
      type: "choices",
      tab: 5,
      list: { id: 1, options: [{ label: "Cairo", disabled: false }], chosen: null, cut: false },
    });
    await shown(({ list }) => list !== undefined);
    page.picks(0);
    await says(guest, await hears(guest, "choose"));
    await takes(guest, true);
    await shown(({ typing }) => typing !== undefined);
    page.stopsTyping();
    await opens(now, 3, 2);
  }),
);

void test("no letter goes into a page the person tapped nothing in", LIMIT, () =>
  onField(async (now) => {
    const { guest, page } = now;
    page.types(`${START}Noor`);
    await says(guest, await hears(guest, "text"));
    page.presses("Enter");
    const enter = await hears(guest, "key");
    await says(guest, enter);
    await pictures(now, guest, { number: 2, document: 2 });
    assert.deepEqual([page.shown().typing, page.shown().told], [undefined, undefined]);
    // The new page put its own field in use.
    await takes(guest, true);
    await pictures(now, guest, { number: 3, document: 2 });
    assert.equal(page.shown().typing, undefined);
    page.types(`${START}Noor Haddad`);
    page.presses("Backspace");
    await opens(now, 4, 2);
    page.types(`${START}a`);
    page.types(`${START}ab`);
    const letter = await hears(guest, "text", 2);
    await pictures(now, guest, { number: 5, document: 3 });
    assert.deepEqual([page.shown().typing, page.shown().told], [undefined, "cut"]);
    await says(guest, letter);
    await opens(now, 6, 3);
    assert.deepEqual(typed(guest), ["<tap>", "Noor", "<Enter>", "<tap>", "a", "<tap>"]);
  }),
);

void test(
  "the keyboard closes with the field, with control and with a text that went wrong",
  LIMIT,
  () =>
    onField(async (now) => {
      const { guest, page, shown } = now;
      page.types(`${START}half of this`);
      page.presses("Enter");
      await says(guest, await hears(guest, "text"), "unheard");
      await shown(({ told, typing }) => told === "cut" && typing === undefined);
      await opens(now, 2, 2);
      assert.equal(page.shown().told, undefined);
      page.types(`${START}x`);
      await says(guest, await hears(guest, "text", 2), "tapFirst");
      await shown(({ told }) => told === "tapFirst");
      await opens(now, 3, 3);
      await takes(guest, false);
      await shown(({ typing }) => typing === undefined);
      await opens(now, 4, 4);
      page.types(`${START}y`);
      await hears(guest, "text", 3);
      await holds(guest, false);
      const { told } = await shown(({ typing, yours }) => typing === undefined && !yours);
      assert.equal(told, "cut");
      // The key after the text that went wrong never left.
      assert.ok(!guest.heard.some(({ type }) => type === "key"));
    }),
);

void test(
  "the field that takes text stays in view over the keyboard, at the page's own size",
  LIMIT,
  () =>
    onField(async ({ guest, page }) => {
      page.sized({ width: 390, height: 260 }, true);
      // The field was tapped 500 down, and 260 are left. The picture ends 600 down.
      assert.equal(page.fingers.lie().y, -340);
      page.stopsTyping();
      page.sized({ width: 390, height: 600 });
      assert.equal(page.fingers.lie().y, 0);
      page.presses("Tab");
      assert.equal(guest.heard.filter(({ type }) => type === "watch").length, 1);
    }),
);

void test("the field stays in view while the keyboard is open, and no longer", LIMIT, () =>
  onField(async ({ page }) => {
    const { fingers } = page;
    page.sized({ width: 390, height: 300 }, true);
    assert.equal(fingers.lie().y, -300);
    page.stopsTyping();
    page.sized({ width: 390, height: 600 }, true);
    page.sized({ width: 390, height: 300 }, true);
    assert.equal(fingers.lie().y, 0);
  }),
);

void test("a button of the bar waits until what was typed is in the page", LIMIT, () =>
  onField(async (now) => {
    const { guest, page, shown } = now;
    page.types(`${START}Noor`);
    page.types(`${START}Noor H`);
    void page.handBack();
    assert.deepEqual([page.shown().asking, page.shown().typing], ["handBack", undefined]);
    await says(guest, await hears(guest, "text"));
    const last = await hears(guest, "text", 2);
    await pictures(now, guest, { number: 2 });
    assert.ok(!guest.heard.some(({ type }) => type === "call"));
    await says(guest, last);
    const call = await hears(guest, "call");
    await guest.end.send({ type: "answer", id: call.id, done: true });
    await shown(({ asking }) => asking === undefined);
    assert.equal(page.shown().told, undefined);
  }),
);

void test("a screen that comes over the page waits for what the person typed on it", LIMIT, () =>
  onField(async ({ guest, page, shown }) => {
    page.types(`${START}Noor`);
    page.types(`${START}Noor H`);
    let left = false;
    const leaves = page.settles().then(() => (left = true));
    assert.equal(page.shown().typing, undefined);
    await says(guest, await hears(guest, "text"));
    const last = await hears(guest, "text", 2);
    assert.equal(left, false);
    await says(guest, last);
    await leaves;
    page.watched(false);
    page.watched(true);
    await shown(({ tab }) => tab !== undefined);
    assert.equal(page.shown().told, undefined);
  }),
);

void test("Hand back goes on after a while, and says that not all went in", LIMIT, () =>
  onField(async (now) => {
    const { at, guest, page, shown } = now;
    page.types(`${START}Noor`);
    void page.handBack();
    await hears(guest, "text");
    assert.equal(page.shown().told, undefined);
    at.clock.waiting.find(({ ms }) => ms === SETTLES_MS)?.run();
    const call = await hears(guest, "call");
    assert.equal(call.name, "handBack");
    await holds(guest, false);
    await guest.end.send({ type: "answer", id: call.id, done: true });
    await shown(({ asking, yours }) => asking === undefined && !yours);
    assert.equal(page.shown().told, "cut");
  }),
);

void test("Reload goes to the page it was pressed on, and to none that comes after", LIMIT, () =>
  onField(async (now) => {
    const { guest, page, shown } = now;
    page.presses("Enter");
    const enter = await hears(guest, "key");
    void page.reload();
    assert.equal(page.shown().asking, "reload");
    await pictures(now, guest, { number: 2, document: 2 });
    const { told } = await shown(({ asking }) => asking === undefined);
    assert.equal(told, "cut");
    await says(guest, enter);
    // Hand back is for the tab, whatever page it shows.
    void page.handBack();
    const call = await hears(guest, "call");
    assert.equal(call.name, "handBack");
  }),
);

void test("letters still on the phone when the connection ends are said to be missing", LIMIT, () =>
  onField(async (now) => {
    const { at, guest, page, shown } = now;
    await pictures(now, guest, { number: 2 });
    taps(now, 100, 100);
    page.types(`${START}Noor`);
    // The page took the tap, and has not said yet what it led to.
    await says(guest, await hears(guest, "tap", 2));
    await pictures(now, guest, { number: 3 });
    guest.end.end();
    const { typing, told } = await shown(({ old }) => old);
    assert.deepEqual([typing, told], [undefined, "cut"]);
    assert.ok(!guest.heard.some(({ type }) => type === "text"));
    // The person reads it once they can go on.
    await nextCall(at.clock);
    const again = await at.computer.guest(2);
    await again.end.allow(at.computer.place);
    await connection(at.link, "open");
    await names(again, 5, TAB);
    await hears(again, "watch");
    await holds(again, false);
    await pictures(now, again);
    assert.equal(page.shown().told, "cut");
  }),
);

void test(
  "a person who left before all was in reads so once they are back on that page",
  LIMIT,
  () =>
    onField(async (now) => {
      const { guest, page, shown } = now;
      page.types(`${START}Noor`);
      await hears(guest, "text");
      page.watched(false);
      assert.equal(page.shown().told, undefined);
      page.watched(true);
      await holds(guest, true);
      await shown(({ yours }) => yours);
      assert.equal(page.shown().told, "cut");
      // The screen draws the line, so the person reads it.
      page.drewLine("cut");
      page.watched(false);
      page.watched(true);
      assert.equal(page.shown().told, undefined);
    }),
);
