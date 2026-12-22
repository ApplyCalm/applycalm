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

void test("another answer, address or method asks something else", () => {
  assert.notEqual(
    post(fields("QSlBvXvLlBBByCBp", "Mira")),
    post(fields("eLNIe0KBHscxMTjo", "Omar")),
  );
  assert.notEqual(post(bytes("a=1")), post(bytes("a=2")));
  assert.notEqual(post(), askOf({ method: "POST", url: `${url}?draft` }));
  assert.notEqual(post(), askOf({ method: "PUT", url }));
});

void test("a form with a file is never one sent again, as Electron tells nothing of what is in it", () => {
  const cv = bytes('name="cv"; filename="cv.pdf"');
  assert.equal(post(cv, { blobUUID: "1" }), undefined);
  assert.equal(post({ blobUUID: "1" }), undefined);
});

const sentAs = (ask: string) => (request: number, at: number) => ({ request, ask, at });
const [draft, form] = [sentAs("draft"), sentAs("form")];
const idsOf = (all: Parameters<typeof onceEach>[0]) => onceEach(all).map(({ request }) => request);

void test("only the newest of the tries that follow one another goes", () => {
  const all = [
    { request: 4, ask: "form", at: 9000 },
    { request: 1, ask: "draft", at: 0 },
    { request: 2, ask: "form", at: 10 },
    { request: 3, ask: "form", at: 5000 },
    { request: 5, ask: undefined, at: 12_000 },
    { request: 6, ask: undefined, at: 15_000 },
  ];
  assert.deepEqual(idsOf(all), [1, 4, 5, 6]);
});

void test("a request sent again after another is no repeat, so each goes in its order", () => {
  const saves = ["yes", "no", "yes"].map((ask, at) => ({ request: at + 1, ask, at: at * 1000 }));
  assert.deepEqual(idsOf(saves), [1, 2, 3]);
  // One not known may be anything, so it parts the tries as well.
  const parted = ["yes", undefined, "yes"].map((ask, at) => ({ request: at, ask, at: at * 1000 }));
  assert.deepEqual(idsOf(parted), [0, 1, 2]);
});

void test("drafts tried again after their form go after it, as the page sent them", () => {
  assert.deepEqual(
    idsOf([draft(1, 0), draft(2, 10), form(3, 20), draft(4, 2000), draft(7, 9000)]),
    [1, 2, 3, 7],
  );
});

void test("requests alike that a page sends at one moment are no retries, so all go in turn", () => {
  assert.deepEqual(idsOf([form(1, 0), draft(2, 5), form(3, 10)]), [1, 2, 3]);
  // Tried again together later, both go in place of those they repeat.
  assert.deepEqual(idsOf([form(1, 0), form(3, 10), form(4, 2004), form(6, 2006)]), [4, 6]);
});
