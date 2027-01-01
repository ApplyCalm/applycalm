// What the list says of an application of the other computer. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import {
  lineWord,
  pageWords,
  standing,
  thereWords,
} from "../../../src/renderer/other/other-words.ts";
import { statusMark } from "../../../src/renderer/workspace/words.ts";
import { JOB } from "./waiting-job.ts";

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

void test("one that waits for a sign-in says on which computer", () => {
  const row = { says: { kind: "waitsForSignIn" } } as const;
  assert.equal(lineWord(i18n.t, row, "en"), "Waits for you to sign in on the other computer");
});

void test("a page is heard in its words, or says where they are", () => {
  const place = { at: "2", of: "3" };
  assert.equal(pageWords(i18n.t, { text: "Rana Example" }, place), "Rana Example");
  assert.match(
    pageWords(i18n.t, { text: "Rana", onFirst: true }, place),
    /^Page 2 .*whole CV.* Rana$/,
  );
  assert.match(pageWords(i18n.t, { text: "", onFirst: true }, place), /^Page 2 .*first page/);
  assert.match(pageWords(i18n.t, { text: "" }, place), /^Page 2 .*other computer/);
});

void test("only what has no card here sends the person to the other computer", () => {
  const there = i18n.t("other.there.goOn", { computer: "Mac" });
  assert.equal(thereWords(i18n.t, { ...JOB, cvChanges: null }, "Mac"), there);
  assert.equal(thereWords(i18n.t, JOB, "Mac"), undefined);
});

void test("a form whose page is open there is gone on with here, and else at the other computer", () => {
  const ready = { ...JOB, waits: "ready", cvChanges: null } as const;
  assert.equal(thereWords(i18n.t, ready, "Mac", true), en.other.there.readyHere);
  const there = i18n.t("other.there.ready", { computer: "Mac" });
  assert.equal(thereWords(i18n.t, ready, "Mac"), there);
  const form = { ...JOB, waits: "form", cvChanges: null } as const;
  assert.equal(
    thereWords(i18n.t, form, "Mac", true),
    "The agent can't go on with this page alone. Open it here or on Mac.",
  );
  const held = { ...form, forms: [{ form: "1", site: "harbour.example", tab: 2, ready: true }] };
  assert.equal(thereWords(i18n.t, held, "Mac", true), en.other.there.heldHere);
});
