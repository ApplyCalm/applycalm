// What another computer says of a fit and of a CV's changes, as the desktop's own cards take it.
// Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { choiceIn, cvItem, fitItem } from "../../../src/renderer/other/card-items.ts";

const FIT: NonNullable<PhoneJob["fit"]> = {
  proposed: "2",
  reasons: ["It names the shop work"],
  strengths: ["Ran a shop for six years"],
  gaps: ["No till training"],
  language: "en",
  cvs: [
    { id: "2", name: "Shop work", language: "en", title: "Shop manager" },
    { id: "3", name: "Office work", language: "ar", title: "" },
  ],
};
const own = { name: "shop.pdf", goes: true, hasText: true };
const CHANGES: NonNullable<PhoneJob["cvChanges"]> = {
  revision: "a",
  language: "en",
  sections: [
    {
      heading: "Experience",
      lines: [
        { text: "Ran the shop.", change: { index: 0, sources: ["Harbour Lane Books", "Skills"] } },
        { text: "Ran the till.", was: "Till work.", change: { index: 1, sources: [] } },
        { text: "Stock.", change: { index: 2, kind: "removed", sources: [] } },
      ],
    },
  ],
  off: [1],
  original: own,
};

void test("the fit card has the CVs with the proposed one, and the agent's words as written", () => {
  const item = fitItem(FIT);
  assert.equal(item.cv, "2");
  assert.deepEqual(item.cvs[0], {
    id: "2",
    name: "Shop work",
    language: "en",
    headline: "Shop manager",
  });
  assert.deepEqual(item.gaps, [{ en: "No till training", ar: "No till training" }]);
  assert.equal(item.chosen, false);
});

void test("a proposed CV that was removed there is named, and can't be chosen", () => {
  const [, office] = FIT.cvs;
  assert.ok(office);
  const item = fitItem({ ...FIT, removed: "Shop work", cvs: [office] });
  assert.deepEqual(
    item.cvs.map(({ id, name, removed }) => [id, name, removed]),
    [
      ["3", "Office work", undefined],
      ["2", "Shop work", true],
    ],
  );
});

void test("a CV the person picked stays the choice once it is removed there, and no other goes", () => {
  assert.deepEqual(choiceIn(FIT, {}), { cv: "2", language: "en" });
  const [shop] = FIT.cvs;
  assert.ok(shop);
  const left = { ...FIT, cvs: [shop] };
  assert.deepEqual(choiceIn(left, { cv: "3", language: "ar" }), { cv: "3", language: "ar" });
});

void test("each changed line says what it does, where it comes from and whether it is kept", () => {
  const { sections, original, language } = cvItem(CHANGES, "en");
  assert.equal(language, "en");
  assert.deepEqual(original, own);
  assert.deepEqual(
    sections[0]?.lines.map(({ change }) => change),
    [
      { kind: "added", index: 0, source: "Harbour Lane Books and Skills", kept: true },
      { kind: "rewritten", index: 1, source: "", kept: false },
      { kind: "removed", index: 2, source: "", kept: true },
    ],
  );
});

void test("a comment the agent has shows on its line until the agent answers it", () => {
  const comments = [{ index: 1, text: "Name the city" }];
  const sent = (changes: typeof CHANGES) =>
    cvItem(changes, "en").sections[0]?.lines.map(({ change }) => change?.sent);
  assert.deepEqual(sent({ ...CHANGES, asked: true, comments }), [
    undefined,
    "Name the city",
    undefined,
  ]);
  assert.deepEqual(sent({ ...CHANGES, comments }), [undefined, undefined, undefined]);
});

void test("the card of another computer names no person, as that computer sends only the changes", () => {
  const item = cvItem(CHANGES, "en");
  assert.deepEqual([item.name, item.headline], [undefined, undefined]);
});

void test("a CV whose language the import kept in words shows as an English one", () => {
  assert.equal(cvItem({ ...CHANGES, language: "Scottish Gaelic" }, "ar").language, "en");
  assert.equal(cvItem({ ...CHANGES, language: "ar" }, "en").language, "ar");
});
