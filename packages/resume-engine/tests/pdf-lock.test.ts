import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { textOf } from "../src/extract.ts";
import { isLocked, unlockedText } from "../src/pdf-lock.ts";

// Made-up CVs only (AGENTS.md, rule 8): macOS's PDFKit wrote cv.pdf again with a password of its
// own, and once more with a password that only its owner needs, to change it.
const fixture = (name: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, "fixtures", name)));
const PASSWORD = "orchard lane";
const open = () => new AbortController().signal;

void test("only a PDF that asks for a password to be read is locked", async () => {
  assert.equal(await isLocked(fixture("locked.pdf")), true);
  assert.equal(await isLocked(fixture("owner-locked.pdf")), false);
  assert.equal(await isLocked(fixture("cv.pdf")), false);
  assert.equal(await isLocked(fixture("cv.docx")), false);
});

void test("the password gives the same text as the PDF without one", async () => {
  const text = await textOf({ kind: "pdf", bytes: fixture("cv.pdf") });
  const locked = fixture("locked.pdf");
  assert.deepEqual(await unlockedText(locked, PASSWORD, { most: 20_000, signal: open() }), {
    text,
  });
  // The bytes are still whole, so a second try can use them.
  assert.equal(await isLocked(locked), true);
});

void test("a wrong password is told apart from a file nothing can be read of", async () => {
  const limits = { most: 20_000, signal: open() };
  const given = (name: string, password: string) => unlockedText(fixture(name), password, limits);
  assert.deepEqual(await given("locked.pdf", "orchard"), { reason: "password" });
  assert.deepEqual(await given("locked.pdf", ""), { reason: "password" });
  assert.deepEqual(await given("cv.docx", PASSWORD), { reason: "unreadable" });
  assert.deepEqual(await given("blank.pdf", PASSWORD), { reason: "noText" });
});

void test("a text past the limit is refused, and one at it is kept", async () => {
  const { length } = await textOf({ kind: "pdf", bytes: fixture("cv.pdf") });
  const given = (most: number) =>
    unlockedText(fixture("locked.pdf"), PASSWORD, { most, signal: open() });
  assert.deepEqual(await given(length - 1), { reason: "longText" });
  const kept = await given(length);
  assert.ok(kept !== undefined && "text" in kept);
});

void test("closing the prompt ends the read with no answer", async () => {
  const stop = new AbortController();
  const reading = unlockedText(fixture("locked.pdf"), PASSWORD, {
    most: 20_000,
    signal: stop.signal,
  });
  stop.abort();
  assert.equal(await reading, undefined);
});
