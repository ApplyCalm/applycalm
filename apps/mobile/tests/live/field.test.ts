// What kind of field the person types into, as the computer says it, on the real connection.
import assert from "node:assert/strict";
import { test } from "node:test";
import { START } from "../../src/live/typed.ts";
import { LIMIT } from "../link/phone-here.ts";
import type { Guest } from "../link/test-computer.ts";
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
      page.types("h", true);
      assert.equal(page.shown().typing, `${START}h`);
      await says(guest, await hears(guest, "text"));
      page.types("ush", true);
      assert.equal(page.shown().typing, `${START}hush`);
      await says(guest, await hears(guest, "text", 2));
      page.types("", true);
      assert.equal(page.shown().typing, `${START}hus`);
      await says(guest, await hears(guest, "key"));
      assert.deepEqual(
        guest.heard.flatMap((one) => (one.type === "text" ? [one.text] : [])),
        ["h", "ush"],
      );
      assert.equal(guest.heard.filter(({ type }) => type === "key").length, 1);
    }),
);
