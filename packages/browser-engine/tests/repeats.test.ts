// Which requests of a page are one sent again. The bodies are as Electron gives them, seen on
// Electron 45.7.0. What a real tab then sends is in apps/desktop/tests/e2e/hold-gaps.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Ask, askOf, likeness, onceEach } from "../src/repeats.ts";

const url = "https://jobs.example/apply";
const post = (...uploadData: { readonly bytes?: Buffer; readonly blobUUID?: string }[]) =>
  askOf({ method: "POST", url, uploadData }).key;
/** What a request with neither a form nor a button asks. */
const keyOf = (method: string, to: string) => askOf({ method, url: to }).key;
const bytes = (text: string) => ({ bytes: Buffer.from(text) });
const fields = (mark: string, name: string) =>
  bytes(
    `------WebKitFormBoundary${mark}\r\nname="name"\r\n\r\n${name}\r\n------WebKitFormBoundary${mark}--\r\n`,
  );

void test("a form sent again asks the same, whatever mark parts its fields", () => {
  assert.equal(post(fields("QSlBvXvLlBBByCBp", "Mira")), post(fields("eLNIe0KBHscxMTjo", "Mira")));
  assert.equal(post(bytes("a=1")), post(bytes("a=1")));
  assert.equal(post(), keyOf("POST", url));
});

void test("a form asks the same by the browser's own writing and by a script's", () => {
  assert.equal(post(bytes("name=Mira")), post(fields("QSlBvXvLlBBByCBp", "Mira")));
  // The browser breaks a line by two characters, and a script by one.
  assert.equal(post(bytes("note=I%0D%0Akeep")), post(bytes("note=I%0Akeep")));
});

void test("a copy of a form as a flat JSON text asks the same as the form", () => {
  assert.equal(post(bytes('{"name":"Mira"}')), post(fields("QSlBvXvLlBBByCBp", "Mira")));
  assert.equal(
    post(bytes('{"years":7,"shift":["Dawn","Dusk"]}')),
    post(bytes("years=7&shift=Dawn&shift=Dusk")),
  );
  assert.notEqual(post(bytes('{"name":"Omar"}')), post(bytes("name=Mira")));
  assert.notEqual(post(bytes('{"name":"Mira","final":true}')), post(bytes("name=Mira")));
});

void test("a JSON text that says more than a form can is no copy of one", () => {
  // What stands around an answer, or that it is missing, may be all that tells two of them apart.
  const all = ['{"draft":{"name":"Mira"}}', '{"form":{"name":"Mira"}}', '{"name":"Mira"}'];
  assert.equal(new Set(all.map((one) => post(bytes(one)))).size, all.length);
  assert.notEqual(post(bytes('{"name":"Mira","note":null}')), post(bytes("name=Mira")));
  assert.notEqual(post(bytes("{}")), post());
  assert.notEqual(post(bytes('{"name":"Mira"}'), { blobUUID: "1" }), post(bytes("name=Mira")));
});

void test("the order of a form's names says nothing, and that of the values under one name does", () => {
  // JSON puts names that are whole numbers first, as job boards name their own questions.
  const own = bytes("name=Mira&31=Yes&7=Dusk");
  assert.equal(post(own), post(bytes('{"name":"Mira","31":"Yes","7":"Dusk"}')));
  assert.equal(post(bytes("shift=Dawn&shift=Dusk&a=1")), post(bytes("a=1&shift=Dawn&shift=Dusk")));
  assert.notEqual(post(bytes("shift=Dawn&shift=Dusk")), post(bytes("shift=Dusk&shift=Dawn")));
});

void test("a number JavaScript can't hold as it is written leaves two JSON texts two", () => {
  const [one, other] = ["12345678901234567890", "12345678901234567891"];
  assert.notEqual(post(bytes(`{"id":${one}}`)), post(bytes(`{"id":${other}}`)));
  assert.notEqual(post(bytes('{"rate":0.1}')), post(bytes('{"rate":0.10000000000000000001}')));
  assert.equal(post(bytes('{"rate":2.5}')), post(bytes("rate=2.5")));
});

const go = { name: "go", value: "next" };
/** What a request says with `text`, where `button` was pressed for it, if that is known. */
const said = (text: string, button?: typeof go): Ask =>
  askOf({ method: "POST", url, uploadData: [bytes(text)] }, button);

void test("a form is the same with and without the field of the button pressed for it, and no other", () => {
  const form = said("name=Mira&go=next", go);
  assert.equal(likeness(form, said("name=Mira", go)), "more");
  assert.equal(likeness(said('{"name":"Mira"}', go), form), "less");
  // The button is known by either of the two, as a press may be over when the other comes.
  assert.equal(likeness(said("name=Mira&go=next"), said("name=Mira", go)), "more");
  assert.equal(likeness(form, said("name=Mira&go=back", go)), undefined);
  assert.equal(likeness(form, said("name=Mira&note=next", go)), undefined);
  assert.equal(likeness(said("name=Mira&go=next"), said("name=Mira")), undefined, "none is known");
});

void test("only one field is the button's, though the form has one like it", () => {
  const form = said("go=next&name=Mira&go=next", go);
  assert.equal(likeness(form, said("go=next&name=Mira", go)), "more");
  assert.equal(likeness(form, said("name=Mira", go)), undefined);
  // Which of them is the button's shows only by the values around it.
  const last = said("go=next&go=back&go=next", go);
  for (const copy of ["go=next&go=back", "go=back&go=next"])
    assert.equal(likeness(last, said(copy, go)), "more", copy);
});

void test("another answer, address or method asks something else", () => {
  assert.notEqual(
    post(fields("QSlBvXvLlBBByCBp", "Mira")),
    post(fields("eLNIe0KBHscxMTjo", "Omar")),
  );
  assert.notEqual(post(bytes("a=1")), post(bytes("a=2")));
  assert.notEqual(post(bytes('{"a":1}')), post(bytes('{"a":2}')));
  assert.notEqual(post(), keyOf("POST", `${url}?draft`));
  assert.notEqual(post(), keyOf("PUT", url));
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
  (text: string, script = true) =>
  (request: number) => ({ request, ask: said(text), script });
const [draft, form, own] = [sentAs("draft=1"), sentAs("name=Mira"), sentAs("name=Mira", false)];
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
  assert.notEqual(live("live").key, keyOf("GET", "wss://other.example/live"));
  // A page's own address still says by its query what it asks.
  assert.notEqual(keyOf("GET", `${url}?a=1`), keyOf("GET", `${url}?a=2`));
});

void test("the browser's own form goes in place of every script's try of it", () => {
  assert.deepEqual(idsOf([own(1), form(2), draft(3), form(4)]), [1, 3]);
  assert.deepEqual(idsOf([form(1), draft(2), own(3)]), [2, 3]);
});

/** A request with `text`, sent while the agent's press of the button counted. */
const pressed = (request: number, text: string, script = true) => ({
  request,
  ask: said(text, go),
  script,
});

void test("the browser's own form goes in place of a copy without its button", () => {
  const [whole, copy] = ["name=Mira&go=next", "name=Mira"];
  assert.deepEqual(idsOf([pressed(1, copy), draft(3), pressed(2, whole, false)]), [2, 3]);
  assert.deepEqual(idsOf([pressed(2, whole, false), pressed(4, copy)]), [2]);
  // Also where a script's copy has the button and the form the page sent by itself has none.
  assert.deepEqual(idsOf([pressed(1, copy, false), pressed(2, whole)]), [1]);
});

void test("of two tries by a script, the one with the button's field goes, or the step stays", () => {
  const [whole, copy] = ["name=Mira&go=next", "name=Mira"];
  assert.deepEqual(idsOf([pressed(1, whole), pressed(2, copy)]), [1]);
  assert.deepEqual(idsOf([pressed(1, copy), pressed(2, whole)]), [2]);
  assert.deepEqual(idsOf([pressed(1, whole), pressed(2, copy), pressed(3, whole)]), [3]);
});

void test("a form goes once, though its page sent it again once the press was over", () => {
  const again = { request: 2, ask: said("name=Mira&go=next"), script: false };
  assert.deepEqual(idsOf([pressed(1, "name=Mira&go=next"), again]), [2]);
});
