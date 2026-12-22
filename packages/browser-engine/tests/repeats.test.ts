// Which requests of a page are one sent again. The bodies are as Electron gives them, seen on
// Electron 45.7.0. What a real tab then sends is in apps/desktop/tests/e2e/hold-gaps.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { askOf, onceEach } from "../src/repeats.ts";

const url = "https://jobs.example/apply";
const post = (...uploadData: { readonly bytes?: Buffer; readonly blobUUID?: string }[]) =>
  askOf({ method: "POST", url, uploadData });
const bytes = (text: string) => ({ bytes: Buffer.from(text) });
const form = (mark: string, name: string, blobUUID: string) =>
  post(
    bytes(`------WebKitFormBoundary${mark}\r\nname="cv"; filename="${name}"\r\n\r\n`),
    { blobUUID },
    bytes(`\r\n------WebKitFormBoundary${mark}--\r\n`),
  );

void test("a form sent again asks the same, whatever mark parts its fields", () => {
  assert.equal(form("QSlBvXvLlBBByCBp", "cv.pdf", "1"), form("eLNIe0KBHscxMTjo", "cv.pdf", "2"));
  assert.equal(post(bytes("a=1")), post(bytes("a=1")));
  assert.equal(askOf({ method: "POST", url }), askOf({ method: "POST", url }));
});

void test("another file, answer, address or method asks something else", () => {
  assert.notEqual(form("QSlBvXvLlBBByCBp", "cv.pdf", "1"), form("eLNIe0KBHscxMTjo", "a.pdf", "2"));
  assert.notEqual(post(bytes("a=1")), post(bytes("a=2")));
  assert.notEqual(post(), askOf({ method: "POST", url: `${url}?draft` }));
  assert.notEqual(post(), askOf({ method: "PUT", url }));
});

void test("a body that is a file alone is never one sent again, as parts of an upload look alike", () => {
  assert.equal(post({ blobUUID: "1" }), undefined);
});

const idsOf = (all: Parameters<typeof onceEach>[0]) => onceEach(all).map(({ request }) => request);

void test("each request goes once, the newest of its tries, in the order they were first sent", () => {
  const all = [
    { request: 4, ask: "draft", at: 5000 },
    { request: 1, ask: "draft", at: 0 },
    { request: 2, ask: "form", at: 10 },
    { request: 3, ask: undefined, at: 20 },
    { request: 5, ask: undefined, at: 5000 },
  ];
  assert.deepEqual(idsOf(all), [4, 2, 3, 5]);
});

void test("requests alike that a page sends at one moment are no retries, so all go in turn", () => {
  const sent = { request: 1, ask: "form", at: 0 };
  const draft = { request: 2, ask: "draft", at: 5 };
  const same = { request: 3, ask: "form", at: 10 };
  assert.deepEqual(idsOf([sent, draft, same]), [1, 2, 3]);
  // Tried again together later, both go in the place of the first two.
  const again = [4, 6].map((request) => ({ request, ask: "form", at: 2000 + request }));
  assert.deepEqual(idsOf([sent, draft, same, ...again]), [4, 2, 6]);
});
