import assert from "node:assert/strict";
import { test } from "node:test";
import { findScreenTextFaults } from "../screen-text.ts";

const screen = (text: string) => ({ path: "apps/desktop/src/renderer/Panel.tsx", text });
const messagesOf = (text: string) =>
  findScreenTextFaults([screen(text)]).map((finding) => finding.message);

void test("attributes that carry no words, and words from the message file, pass", () => {
  const text =
    '<button type="button" className="flex" aria-hidden="true" aria-label={t("menu.open")} title={label}>';
  assert.deepEqual(messagesOf(text), []);
});

void test("words written into an attribute a person reads are a fault", () => {
  for (const attribute of [
    'aria-label="Open menu"',
    "title='Delete'",
    'alt="Logo"',
    'placeholder="Your name"',
    'label={"Language"}',
    "description={`Saved`}",
  ]) {
    assert.deepEqual(messagesOf(`<Thing ${attribute} />`), [
      `Line 1 writes words into an attribute a person reads: ${attribute}`,
    ]);
  }
});

void test("a file outside a screen's code is not read", () => {
  const file = { path: "apps/desktop/scripts/build.ts", text: '<Thing title="Build" />' };
  assert.deepEqual(findScreenTextFaults([file]), []);
});
