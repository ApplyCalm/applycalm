// Which requests of a page are one sent again. The bodies are as Electron gives them, seen on
// Electron 45.7.0. What a real tab then sends is in apps/desktop/tests/e2e/hold-gaps.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { askOf, onceEach } from "../src/repeats.ts";

const url = "https://jobs.example/apply";
const post = (...uploadData: { readonly bytes?: Buffer; readonly blobUUID?: string }[]) =>
  askOf({ method: "POST", url, uploadData });
const bytes = (text: string) => ({ bytes: Buffer.from(text) });
const fields = (mark: string, name: string) =>
  bytes(
    `------WebKitFormBoundary${mark}\r\nname="name"\r\n\r\n${name}\r\n------WebKitFormBoundary${mark}--\r\n`,
  );

void test("a form sent again asks the same, whatever mark parts its fields", () => {
  assert.equal(post(fields("QSlBvXvLlBBByCBp", "Mira")), post(fields("eLNIe0KBHscxMTjo", "Mira")));
  assert.equal(post(bytes("a=1")), post(bytes("a=1")));
  assert.equal(askOf({ method: "POST", url }), askOf({ method: "POST", url }));
});

void test("a form asks the same by the browser's own writing and by a script's", () => {
  assert.equal(post(bytes("name=Mira")), post(fields("QSlBvXvLlBBByCBp", "Mira")));
  // The browser breaks a line by two characters, and a script by one.
  assert.equal(post(bytes("note=I%0D%0Akeep")), post(bytes("note=I%0Akeep")));
});

void test("another answer, address or method asks something else", () => {
  assert.notEqual(
    post(fields("QSlBvXvLlBBByCBp", "Mira")),
    post(fields("eLNIe0KBHscxMTjo", "Omar")),
  );
  assert.notEqual(post(bytes("a=1")), post(bytes("a=2")));
  assert.notEqual(post(bytes('{"a":1}')), post(bytes('{"a":2}')));
  assert.notEqual(post(), askOf({ method: "POST", url: `${url}?draft` }));
  assert.notEqual(post(), askOf({ method: "PUT", url }));
});

const related = (mark: string, text: string) =>
  bytes(`--${mark}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${mark}--\r\n`);

void test("two requests whose parts name no field are told apart by what those hold", () => {
  assert.notEqual(post(related("b1", '{"a":1}')), post(related("b2", '{"a":2}')));
  assert.equal(post(related("b1", '{"a":1}')), post(related("b2", '{"a":1}')));
});

const cv = (mark: string, name: string, file: string) => [
  bytes(
    `--${mark}\r\nname="name"\r\n\r\n${name}\r\n--${mark}\r\nname="cv"; filename="${file}"\r\n\r\n`,
  ),
  { blobUUID: mark },
  bytes(`\r\n--${mark}--\r\n`),
];

void test("a form with a file asks the same as another whose file has that name", () => {
  // Electron tells nothing of what a file holds, so the two may be one, and one press sends one.
  assert.equal(post(...cv("b1", "Mira", "cv.pdf")), post(...cv("b2", "Mira", "cv.pdf")));
  assert.notEqual(post(...cv("b1", "Mira", "cv.pdf")), post(...cv("b2", "Mira", "letter.pdf")));
  assert.notEqual(post(...cv("b1", "Mira", "cv.pdf")), post(...cv("b2", "Omar", "cv.pdf")));
  assert.equal(post({ blobUUID: "1" }), post({ blobUUID: "2" }));
  assert.notEqual(post({ blobUUID: "1" }), post());
});

const sentAs =
  (ask: string, script = true) =>
  (request: number) => ({ request, ask, script });
const [draft, form, own] = [sentAs("draft"), sentAs("form"), sentAs("form", false)];
const idsOf = (all: Parameters<typeof onceEach>[0]) => onceEach(all).map(({ request }) => request);

void test("only the newest try of each request goes, whatever came between", () => {
  assert.deepEqual(idsOf([form(4), draft(1), form(2), form(3)]), [1, 4]);
  assert.deepEqual(idsOf([form(1), draft(2), form(3)]), [2, 3]);
  // Two sent at one moment, as by a page that listens to its button twice.
  assert.deepEqual(idsOf([form(1), form(2)]), [2]);
});

const live = (more: string) => askOf({ method: "GET", url: `wss://jobs.example/${more}` });

void test("a socket to one path is a try of the one before, whatever its query says", () => {
  // A page that hears no answer connects again, often with the time or a new id in its query.
  const tries = ["live?t=1", "live?t=2", "notes?t=1", "live"].map(live);
  const all = tries.map((ask, at) => ({ request: at + 1, ask, script: true }));
  assert.deepEqual(idsOf(all), [3, 4]);
  assert.notEqual(live("live"), askOf({ method: "GET", url: "wss://other.example/live" }));
  // A page's own address still says by its query what it asks.
  assert.notEqual(
    askOf({ method: "GET", url: `${url}?a=1` }),
    askOf({ method: "GET", url: `${url}?a=2` }),
  );
});

void test("the browser's own form goes in place of every script's try of it", () => {
  assert.deepEqual(idsOf([own(1), form(2), draft(3), form(4)]), [1, 3]);
  assert.deepEqual(idsOf([form(1), draft(2), own(3)]), [2, 3]);
});
