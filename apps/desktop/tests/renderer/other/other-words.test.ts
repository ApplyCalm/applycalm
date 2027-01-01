// What the list says of an application of the other computer. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import { lineWord, standing } from "../../../src/renderer/other/other-words.ts";
import { statusMark } from "../../../src/renderer/workspace/words.ts";

const i18n = createInstance();
await i18n.init({ lng: "en", resources: { en: { translation: en } } });

void test("an application says its status, and that its posting closed in place of it", () => {
  const ready = standing(i18n.t, { status: "ready" });
  assert.deepEqual(ready, { says: en.status.ready, mark: statusMark("ready") });
  const closed = standing(i18n.t, { status: "ready", closed: true });
  assert.equal(closed.says, en.posting.closed);
  assert.notDeepEqual(closed.mark, statusMark("ready"));
});

void test("a place in the line has the digits of the person's language", () => {
  const row = { says: { kind: "place", place: 2, total: 3 } } as const;
  assert.equal(lineWord(i18n.t, row, "en"), i18n.t("line.placeOf", { place: "2", total: "3" }));
  const arabic = i18n.t("line.placeOf", { place: "٢", total: "٣" });
  assert.equal(lineWord(i18n.t, row, "ar-u-nu-arab"), arabic);
});
