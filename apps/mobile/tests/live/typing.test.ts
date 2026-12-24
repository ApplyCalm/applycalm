// What the person types with the phone's keyboard, on its way to the page, on the real connection.
import assert from "node:assert/strict";
import { test } from "node:test";
import { START } from "../../src/live/typed.ts";
import { LIMIT } from "../link/phone-here.ts";
import type { Guest } from "../link/test-computer.ts";
import { hears, holds, onField, pictures, says, taps } from "./page-here.ts";

/** What went into the page, in its order. */
const typed = ({ heard }: Guest) =>
  heard.flatMap((one) => {
    if (one.type === "text") return [one.text];
    if (one.type === "key") return [`<${one.key}>`];
    return one.type === "tap" ? ["<tap>"] : [];
  });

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
      // With nothing typed before it, Backspace takes what the page's own field held.
      page.types("");
      assert.equal(page.shown().typing, START);
      await says(guest, await hears(guest, "key", 2));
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

void test("a tap elsewhere and the keyboard's end send what was typed first", LIMIT, () =>
  onField(async (now) => {
    const { guest, page } = now;
    page.types(`${START}a`);
    page.types(`${START}ab`);
    taps(now, 100, 100);
    await hears(guest, "tap", 2);
    assert.deepEqual(typed(guest), ["<tap>", "a", "b", "<tap>"]);
    assert.equal(page.shown().typing, START);
    page.types(`${START}c`);
    page.stopsTyping();
    assert.equal(page.shown().typing, undefined);
    await hears(guest, "text", 3);
    assert.deepEqual(typed(guest).at(-1), "c");
    // The answers of what went before the keyboard closed open nothing and send nothing again.
    for (const one of guest.heard)
      if (one.type === "text" || one.type === "tap") await says(guest, one);
    page.types(`${START}d`);
    assert.equal(page.shown().typing, undefined);
  }),
);

void test(
  "the keyboard closes with the field, with control and with a text that went wrong",
  LIMIT,
  () =>
    onField(async (now) => {
      const { guest, page, shown } = now;
      const reopens = async (count: number) => {
        taps(now, 100, 500);
        await says(guest, await hears(guest, "tap", count));
        await guest.end.send({ type: "field", tab: 5, takesText: true });
        await shown(({ typing }) => typing !== undefined);
      };
      page.types(`${START}half of this`);
      page.presses("Enter");
      await says(guest, await hears(guest, "text"), "unheard");
      await shown(({ told, typing }) => told === "cut" && typing === undefined);
      await reopens(2);
      assert.equal(page.shown().told, undefined);
      page.types(`${START}x`);
      await says(guest, await hears(guest, "text", 2), "tapFirst");
      await shown(({ told }) => told === "tapFirst");
      await reopens(3);
      await guest.end.send({ type: "field", tab: 5, takesText: false });
      await shown(({ typing }) => typing === undefined);
      await reopens(4);
      page.types(`${START}y`);
      await hears(guest, "text", 3);
      await holds(guest, false);
      await shown(({ typing, yours }) => typing === undefined && !yours);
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
