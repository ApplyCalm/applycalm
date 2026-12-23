// What the page may send of a message's pictures, and what it is given back (rule 26).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DOCUMENT_TEXT_MAX,
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
} from "@applycalm/core/picture-kind";
import { Schema } from "effect";
import {
  DocumentAskSchema,
  parseDocumentText,
  parsePictureAddress,
  PictureAskSchema,
  PicturedAnswerSchema,
  PicturedMessageSchema,
} from "../../src/shared/job-pictures.ts";

const isMessage = Schema.is(PicturedMessageSchema);
const isAnswer = Schema.is(PicturedAnswerSchema);
const isAsk = Schema.is(PictureAskSchema);

// Made-up data only (AGENTS.md, rule 8).
const TEXT = "The form asks this.";
const picture = (size: number, name = "question.png") => ({ name, bytes: new Uint8Array(size) });
const message = (pictures: readonly unknown[], text = TEXT) => ({
  application: "12",
  text,
  pictures,
});

void test("a message with pictures names its application, has words and holds bytes", () => {
  assert.ok(isMessage(message([picture(64)])));
  assert.ok(!isMessage(message([])), "no picture");
  assert.ok(!isMessage(message([picture(64)], "")), "no words");
  assert.ok(!isMessage(message([picture(64)], "w".repeat(4001))), "too many words");
  assert.ok(!isMessage({ ...message([picture(64)]), application: "12; DROP" }), "no id");
  // Bytes are bytes: a list of numbers and a text are refused.
  assert.ok(!isMessage(message([{ name: "question.png", bytes: [137, 80, 78, 71] }])));
  assert.ok(!isMessage(message([{ name: "question.png", bytes: "iVBORw0KGgo=" }])));
  assert.ok(!isMessage(message([{ bytes: new Uint8Array(64) }])), "no name");
});

void test("a message's pictures stop at the size of one, at their count and at their size together", () => {
  assert.ok(isMessage(message([picture(PICTURE_BYTES_MAX)])));
  assert.ok(!isMessage(message([picture(PICTURE_BYTES_MAX + 1)])));
  assert.ok(isMessage(message([picture(64, "n".repeat(PICTURE_NAME_MAX))])));
  assert.ok(!isMessage(message([picture(64, "n".repeat(PICTURE_NAME_MAX + 1))])));
  const many = (count: number) => Array.from({ length: count }, () => picture(64));
  assert.ok(isMessage(message(many(PICTURES_MAX))));
  assert.ok(!isMessage(message(many(PICTURES_MAX + 1))));
  const half = PICTURES_BYTES_MAX / 2;
  assert.ok(isMessage(message([picture(half), picture(half)])));
  assert.ok(!isMessage(message([picture(half), picture(half), picture(1)])));
});

void test("an answer with files names its question, has words and holds as much as a message", () => {
  const answer = (change: object = {}) => ({
    ...message([picture(64)]),
    number: 1,
    save: false,
    ...change,
  });
  assert.ok(isAnswer(answer()));
  assert.ok(!isAnswer(answer({ pictures: [] })), "no file");
  assert.ok(!isAnswer(answer({ text: "" })), "no words");
  assert.ok(!isAnswer(answer({ text: "w".repeat(4001) })), "too many words");
  assert.ok(!isAnswer(answer({ number: 0 })), "no question");
  assert.ok(!isAnswer(answer({ save: undefined })), "no word on saving it");
  assert.ok(!isAnswer(answer({ application: "../12" })), "no id");
  assert.ok(!isAnswer(answer({ text: undefined, choice: "yes" })), "a Yes with a file");
  const many = Array.from({ length: PICTURES_MAX + 1 }, () => picture(64));
  assert.ok(!isAnswer(answer({ pictures: many })), "too many files");
  assert.ok(!isAnswer(answer({ pictures: [picture(PICTURE_BYTES_MAX + 1)] })), "too large a file");
});

void test("a pasted text comes as words within an attachment's length, with its size", () => {
  const pasted = { name: "pasted-text.txt", text: "Example", size: 7 };
  assert.ok(isMessage(message([pasted, picture(64)])));
  assert.ok(isMessage(message([{ ...pasted, text: "a".repeat(DOCUMENT_TEXT_MAX) }])));
  assert.ok(!isMessage(message([{ ...pasted, text: "a".repeat(DOCUMENT_TEXT_MAX + 1) }])));
  assert.ok(!isMessage(message([{ ...pasted, text: "" }])));
  assert.ok(!isMessage(message([{ ...pasted, size: -1 }])));
  assert.ok(!isMessage(message([{ ...pasted, size: PICTURE_BYTES_MAX + 1 }])));
  assert.ok(!isMessage(message([{ name: pasted.name, text: pasted.text }])), "no size");
});

void test("a preview needs both ids and a copy can name only bounded text", () => {
  const ask = Schema.is(DocumentAskSchema);
  const request = { application: "12", document: 3 };
  assert.ok(ask(request));
  assert.ok(ask({ ...request, copy: "Example" }));
  assert.ok(!ask({ ...request, application: "../12" }));
  assert.ok(!ask({ ...request, document: -1 }));
  assert.ok(!ask({ ...request, document: 1.5 }));
  assert.ok(!ask({ ...request, copy: "a".repeat(20_001) }));
  assert.equal(parseDocumentText(null), null);
  assert.equal(parseDocumentText("Example"), "Example");
  assert.throws(() => parseDocumentText("a".repeat(20_001)));
});

void test("a picture is asked for by its application and its own number", () => {
  assert.ok(isAsk({ application: "12", picture: 3 }));
  for (const bad of [
    { application: "12", picture: 0 },
    { application: "12", picture: 1.5 },
    { application: "12", picture: "3" },
    { application: "../12", picture: 3 },
    { application: "12" },
  ])
    assert.ok(!isAsk(bad), JSON.stringify(bad));
});

void test("the page is given a picture as an address of one of the four kinds, or none", () => {
  assert.equal(parsePictureAddress(null), null);
  assert.equal(
    parsePictureAddress("data:image/png;base64,iVBORw0KGgo="),
    "data:image/png;base64,iVBORw0KGgo=",
  );
  for (const bad of [
    "https://example.com/a.png",
    "data:image/svg+xml;base64,PHN2Zy8+",
    "data:text/html;base64,PGI+",
    'data:image/png;base64,iVBOR"><script>',
    "file:///etc/hosts",
  ])
    assert.throws(() => parsePictureAddress(bad), bad);
});
