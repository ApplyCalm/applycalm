// A paste too long for a message becomes a text file of the draft, by T3 Code's rule
// (packages/client-runtime/src/textPaste.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { DOCUMENT_TEXT_MAX, PICTURES_MAX } from "@applycalm/core/picture-kind";
import type { DraftAttachment } from "../../../src/renderer/workspace/picture-draft.ts";
import {
  foldedInto,
  nextPastedName,
  pasteIsLong,
} from "../../../src/renderer/workspace/text-paste.ts";

const MAX = 4000;
const at = (value: string, selectionStart = value.length, selectionEnd = selectionStart) => ({
  value,
  selectionStart,
  selectionEnd,
});
const EMPTY = {
  text: "",
  pictures: [],
  fields: [],
  mentions: [],
  interrupted: [],
  refused: undefined,
  unsent: false,
};
const file = (name: string): DraftAttachment => ({
  key: name,
  name,
  kind: "docx",
  bytes: new Uint8Array(1),
});

void test("a paste is long once the message would hold more than its limit", () => {
  assert.equal(pasteIsLong(at(""), "a".repeat(MAX), MAX), false);
  assert.equal(pasteIsLong(at(""), "a".repeat(MAX + 1), MAX), true);
  assert.equal(pasteIsLong(at("Hello"), "a".repeat(MAX - 5), MAX), false);
  assert.equal(pasteIsLong(at("Hello"), "a".repeat(MAX - 4), MAX), true);
});

void test("a line break of Windows counts as the one character the field makes of it", () => {
  assert.equal(pasteIsLong(at(""), "a\r\n".repeat(MAX / 2), MAX), false);
  assert.equal(pasteIsLong(at(""), `${"a\r\n".repeat(MAX / 2)}a`, MAX), true);
});

void test("a paste over a selection counts what is left of the message", () => {
  assert.equal(pasteIsLong(at("Hello", 0, 5), "a".repeat(MAX), MAX), false);
  assert.equal(pasteIsLong(at("Hello", 1, 5), "a".repeat(MAX), MAX), true);
});

void test("a paste of blank lines alone stays in the message, since a file of it says nothing", () => {
  assert.equal(pasteIsLong(at(""), "\n".repeat(MAX + 1), MAX), false);
});

void test("each pasted file of a draft has a name of its own", () => {
  assert.equal(nextPastedName([]), "pasted-text.txt");
  assert.equal(nextPastedName(["Pasted-Text.txt"]), "pasted-text-2.txt");
  assert.equal(nextPastedName(["pasted-text.txt", "pasted-text-2.txt"]), "pasted-text-3.txt");
});

void test("a long paste joins the draft whole, after what it held, and the box says so", () => {
  const text = "سطر\r\n".repeat(2000);
  const box = foldedInto({ ...EMPTY, pictures: [file("cv.docx")], text: "Read this" }, text);
  const [held, pasted] = box.pictures;
  assert.equal(held?.name, "cv.docx");
  const kept = "سطر\n".repeat(2000);
  assert.ok(pasted !== undefined && "text" in pasted);
  assert.equal(pasted.text, kept);
  assert.equal(pasted.size, new TextEncoder().encode(kept).length);
  assert.equal(pasted.name, "pasted-text.txt");
  assert.equal(box.folded, "pasted-text.txt");
  assert.equal(box.text, "Read this");
  assert.equal(box.refused, undefined);
});

void test("a paste too long for a file, or for a full draft, is refused and changes no file", () => {
  const long = foldedInto(EMPTY, "a".repeat(DOCUMENT_TEXT_MAX + 1));
  assert.deepEqual(long.refused, { reason: "pasteLong" });
  assert.deepEqual(long.pictures, []);
  const pictures = Array.from({ length: PICTURES_MAX }, (_, index) => file(`${index}.docx`));
  const full = foldedInto({ ...EMPTY, pictures }, "a".repeat(MAX + 1));
  assert.deepEqual(full.refused, { reason: "pasteOver" });
  assert.equal(full.pictures, pictures);
  assert.equal(full.folded, undefined);
});
