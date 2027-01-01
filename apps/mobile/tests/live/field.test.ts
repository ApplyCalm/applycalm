// What kind of field the person types into, as the computer says it, on the real connection.
import assert from "node:assert/strict";
import { test } from "node:test";
import { START } from "../../src/live/typed.ts";
import { LIMIT } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import type { Guest } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { hears, onField, says } from "./page-here.ts";

const takes = (guest: Guest, password: boolean) =>
  guest.end.send({ type: "field", tab: 5, takesText: true, ...(password ? { password } : {}) });

void test("a password is typed into a field no keyboard learns from, and no other is", LIMIT, () =>
  onField(async ({ guest, page, shown }) => {
    assert.equal(page.shown().secret, false);
    page.presses("Tab");
    await says(guest, await hears(guest, "key"));
    await takes(guest, true);
    assert.equal((await shown(({ secret }) => secret)).typing, START);
    page.presses("Tab");
    await says(guest, await hears(guest, "key", 2));
    await takes(guest, false);
    await shown(({ secret, typing }) => !secret && typing === START);
    await takes(guest, true);
    await shown(({ secret }) => secret);
    page.stopsTyping();
    assert.deepEqual([page.shown().typing, page.shown().secret], [undefined, false]);
  }),
);

void test(
  "the first key in a password field, which an iPhone empties for it, loses nothing",
  LIMIT,
  () =>
    onField(async ({ guest, page, shown }) => {
      await takes(guest, true);
      await shown(({ secret }) => secret);
      // It tells of the emptying on its own, and of the letter after that.
      page.types("", { key: "h" });
      page.types("h", { key: "h" });
      assert.equal(page.shown().typing, `${START}h`);
      await says(guest, await hears(guest, "text"));
      // Pasted, so there was no key.
      page.types("", { key: undefined });
      page.types("ush", { key: undefined });
      assert.equal(page.shown().typing, `${START}hush`);
      await says(guest, await hears(guest, "text", 2));
      page.types("", { key: "Backspace" });
      assert.equal(page.shown().typing, `${START}hus`);
      await says(guest, await hears(guest, "key"));
      assert.deepEqual(
        guest.heard.flatMap((one) => (one.type === "text" ? [one.text] : [])),
        ["h", "ush"],
      );
      assert.equal(guest.heard.filter(({ type }) => type === "key").length, 1);
    }),
);

/** What went into the page, in its order. */
const typed = ({ heard }: Guest) =>
  heard.flatMap((one) => {
    if (one.type === "text") return [one.text];
    return one.type === "key" ? [`<${one.key}>`] : [];
  });

/** The field took the text `count` its own way, as one with a longest length does. */
const alters = async (guest: Guest, count = 1) => {
  const { id } = await hears(guest, "text", count);
  await guest.end.send({ type: "input", id, became: "sent", kept: false });
};

void test("a correction takes back nothing of a field that did not keep the text", LIMIT, () =>
  onField(async ({ guest, page }) => {
    page.types(`${START}Noora`);
    await alters(guest);
    page.types(`${START}Noora H`);
    await says(guest, await hears(guest, "text", 2));
    // The page ends with " H" alone, so that much can be put right.
    page.types(`${START}Noora K`);
    await says(guest, await hears(guest, "key"));
    await says(guest, await hears(guest, "text", 3));
    // This keyboard changes the word before too, which the page has in its own way.
    page.types(`${START}Nour K`);
    page.types(`${START}Nour Ka`);
    await says(guest, await hears(guest, "text", 4));
    assert.deepEqual(typed(guest), ["Noora", " H", "<Backspace>", "K", "a"]);
    assert.equal(page.shown().typing, `${START}Nour Ka`);
  }),
);

void test("Backspace in a field that did not keep the text takes one letter each time", LIMIT, () =>
  onField(async ({ guest, page, shown }) => {
    page.types(`${START}Noora`);
    page.types(`${START}Noora H`);
    await alters(guest);
    await says(guest, await hears(guest, "text", 2));
    page.types(`${START}Noora`);
    page.types(`${START}Noor`);
    await says(guest, await hears(guest, "key"));
    await says(guest, await hears(guest, "key", 2));
    await says(guest, await hears(guest, "key", 3));
    page.types("");
    await says(guest, await hears(guest, "key", 4));
    const back = "<Backspace>";
    assert.deepEqual(typed(guest), ["Noora", " H", back, back, back, back]);
    page.types(`${START}Mira`);
    page.presses("Tab");
    page.types(`${START}x`);
    await alters(guest, 3);
    await says(guest, await hears(guest, "key", 5));
    await says(guest, await hears(guest, "text", 4));
    page.types(START);
    await says(guest, await hears(guest, "key", 6));
    assert.deepEqual(typed(guest).slice(-4), ["Mira", "<Tab>", "x", back]);
    assert.equal((await shown(({ typing }) => typing === START)).told, undefined);
  }),
);
