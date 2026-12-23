// What a picture is by its bytes, which the page asks before it sends one and the store asks
// before it keeps one (PROGRESS, Questions 68).
import assert from "node:assert/strict";
import { test } from "node:test";
import { documentKind, namesEncryption, pictureKind } from "../src/picture-kind.ts";

const bytesOf = (words: string) => new TextEncoder().encode(words);
const archive = (path: string) =>
  new TextEncoder().encode(`PK\u0003\u0004[Content_Types].xml\0_rels/.rels\0${path}`);

void test("a Word package can name a different document part without admitting other Office files", () => {
  assert.equal(documentKind(archive("word/document2.xml")), "docx");
  assert.equal(documentKind(archive("xl/workbook.xml")), null);
  assert.equal(documentKind(archive("ppt/presentation.xml")), null);
});

void test("locked Office files can be explained without treating every compound file as Word", () => {
  const header = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const locked = Buffer.concat([header, Buffer.from("EncryptedPackage\0", "utf16le")]);
  assert.equal(documentKind(header), null);
  assert.equal(documentKind(locked), "locked");
});

// Made-up data only (AGENTS.md, rule 8): each file is the first bytes of its kind, then filler.
const filled = (head: readonly number[], size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(head);
  return bytes;
};
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const WEBP = filled([0x52, 0x49, 0x46, 0x46, 0x38, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 64);

void test("a picture's kind is read from its first bytes, whatever follows them", () => {
  assert.equal(pictureKind(filled(PNG_HEAD, 64)), "png");
  assert.equal(pictureKind(filled([0xff, 0xd8, 0xff, 0xe0], 64)), "jpeg");
  assert.equal(pictureKind(filled([0x47, 0x49, 0x46, 0x38, 0x37, 0x61], 16)), "gif");
  assert.equal(pictureKind(filled([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 16)), "gif");
  assert.equal(pictureKind(WEBP), "webp");
});

void test("bytes that start as no GIF, JPEG, PNG or WebP are no picture", () => {
  assert.equal(pictureKind(filled([0x25, 0x50, 0x44, 0x46, 0x2d], 64)), null);
  assert.equal(
    pictureKind(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    null,
  );
  assert.equal(pictureKind(filled([0x47, 0x49, 0x46, 0x38, 0x38, 0x61], 16)), null);
  assert.equal(pictureKind(new Uint8Array(0)), null);
});

void test("too few bytes of a kind's start tell no kind", () => {
  assert.equal(pictureKind(WEBP.slice(0, 11)), null);
  assert.equal(pictureKind(WEBP.slice(0, 12)), "webp");
  assert.equal(pictureKind(new Uint8Array(PNG_HEAD.slice(0, 7))), null);
  assert.equal(pictureKind(new Uint8Array([0xff, 0xd8])), null);
});

void test("a PDF names its encryption in the clear, so only such a file is opened to ask for a password", () => {
  assert.equal(namesEncryption(bytesOf("%PDF-1.7\n1 0 obj\ntrailer << /Encrypt 9 0 R >>")), true);
  assert.equal(namesEncryption(bytesOf("%PDF-1.7\n1 0 obj\ntrailer << /Root 1 0 R >>")), false);
});
