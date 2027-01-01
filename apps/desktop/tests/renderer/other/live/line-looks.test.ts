import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../../locales/en/app.json" with { type: "json" };
import { lineLook } from "../../../../src/renderer/other/live/line-looks.ts";

const i18n = createInstance();
await i18n.init({ lng: "en", resources: { en: { translation: en } } });
const words = (line: Parameters<typeof lineLook>[1]) => lineLook(i18n.t, line, "Studio").words;

void test("a page that nobody has tells the person to take it", () => {
  assert.equal(words(undefined), en.other.page.line.take);
  assert.equal(words("yours"), en.other.page.line.yours);
});

void test("what only the other computer can mend names that computer", () => {
  for (const line of [
    "asks",
    "notOpenedThere",
    "crashedThere",
    "messageThere",
    "ownSetup",
  ] as const)
    assert.match(words(line), /Studio/, line);
});

void test("a page that is late looks another way than a click that was refused", () => {
  const [late, refused] = [
    lineLook(i18n.t, "late", "Studio"),
    lineLook(i18n.t, "refused", "Studio"),
  ];
  assert.notEqual(late.icon, refused.icon);
  assert.notEqual(late.tone, refused.tone);
});
