import assert from "node:assert/strict";
import { test } from "node:test";
import { unknownNames, wentWithCv } from "./tally.ts";

const FORMS = { own: [{ name: "orchard" }], lever: [{ name: "tallbird" }] };

void test("a name that is no group and no form is told, and the others are not", () => {
  assert.deepEqual(unknownNames(["leverr", "own", "tallbird"], FORMS), ["leverr"]);
  assert.deepEqual(unknownNames([], FORMS), []);
});

const VISIT = "https://c.spl.greenhouse.io/visit";
const cv = (answer: object) => ({
  asked: "cv.pdf",
  answer: { ...answer, at: 100 },
});
const sends = (address: string, body = "name=cv.pdf", at = 200) => [
  { method: "POST", address, body, at },
];

void test("a CV counts as sent on when its own act went through and the page sent it", () => {
  const upload = sends("https://orchard.example/files");
  const went = (one: Parameters<typeof wentWithCv>[0], sent = upload) =>
    wentWithCv(one, [one], sent);
  assert.equal(went(cv({ acted: true })), true);
  assert.equal(went(cv({ acted: true, rewritten: true })), true);
  assert.equal(went(cv({ refused: "unknown_element" })), false);
  assert.equal(went(cv({ acted: true }), sends(VISIT)), false);
  assert.equal(went(cv({ acted: true }), []), false);
  assert.equal(went({ asked: "Rana", answer: { acted: true, at: 100 } }), false);
});

void test("what the page sent before the CV was chosen did not carry it", () => {
  const one = cv({ acted: true });
  const help = '{"filename":"cv.pdf","action":"view_help"}';
  const early = sends("https://orchard.example/record-help", help, 50);
  assert.equal(wentWithCv(one, [one], early), false);
  const upload = sends("https://orchard.example/files", '{"filename":"cv.pdf"}');
  assert.equal(wentWithCv(one, [one], [...early, ...upload]), true);
});

void test("only what holds the file or names it as a value was an upload", () => {
  const one = cv({ acted: true });
  const went = (body: string) =>
    wentWithCv(one, [one], sends("https://orchard.example/files", body));
  for (const upload of [
    'Content-Disposition: form-data; name="file"; filename="cv.pdf"\r\n\r\n',
    'Content-Disposition: form-data; name="paths[]"\r\n\r\ncv.pdf\r\n--',
    '{"filename":"cv.pdf","size":19}',
    "size=19&name=cv.pdf",
    "%PDF-1.4 made-up CV",
  ])
    assert.equal(went(upload), true, upload);
  for (const other of [
    "opened help about cv.pdf",
    "name=old-cv.pdf",
    '{"tip":"Name it cv.pdf"}',
    '{"cv.pdf":false}',
  ])
    assert.equal(went(other), false, other);
});

void test("a CV that was sent on counts for no field when two of them took a file", () => {
  const upload = sends("https://orchard.example/files");
  const [first, second] = [cv({ acted: true }), cv({ acted: true })];
  assert.equal(wentWithCv(first, [first, second], upload), false);
  assert.equal(wentWithCv(second, [first, second], upload), false);
  const refused = cv({ refused: "unknown_element" });
  assert.equal(wentWithCv(first, [first, refused], upload), true);
});
