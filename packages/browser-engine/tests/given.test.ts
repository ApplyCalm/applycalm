import assert from "node:assert/strict";
import { test } from "node:test";
import { carries, gives, givesAlone, longOf, mentions, shapeOf } from "../src/given.ts";
import type { Body } from "../src/fields.ts";

// Made-up answers of one form, as the read of its fields gives them.
const FORM = { names: ["first_name", "email", "resume"], values: ["Samira", "samira@example.com"] };
const URL = "https://jobs.example/apply";

const part = (name: string, value: string): string =>
  `--b\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
const body = (text: string): Body => [{ bytes: Buffer.from(text) }];
const sends = (text: string, form = FORM) => carries({ url: URL, body: body(text) }, form);
const holding = (...values: string[]) => ({ names: [], values });

void test("a request that holds an answer of the form carries it, however the page writes it", () => {
  assert.equal(sends(`${part("a", "Samira")}--b--\r\n`), true);
  assert.equal(sends('{"a":"samira@example.com"}'), true);
  assert.equal(sends("a=samira%40example.com"), true);
  assert.equal(carries({ url: `${URL}?a=Samira+Haddad` }, holding("Samira Haddad")), true);
  assert.equal(sends('{"a":{"b":[1,"Samira"]}}'), true);
  assert.equal(sends(new URLSearchParams({ all: '{"a":"Samira"}' }).toString()), true);
  // Several JSON texts of one body, a line each.
  assert.equal(sends('{"step":1}\n{"a":"Samira"}'), true);
});

void test("an answer is found by what it says, whichever characters its writing changes", () => {
  for (const value of ["(555) 123-4567", "O'Brien", "wow! ~me*", "100% & more", "سميرة حداد"]) {
    const form = new URLSearchParams({ a: value }).toString();
    assert.equal(sends(form, holding(value)), true, form);
    assert.equal(carries({ url: `${URL}?${form}` }, holding(value)), true, form);
    assert.equal(sends(`a=${encodeURIComponent(value)}`, holding(value)), true, form);
  }
  // A field of several lines holds one character for each break, and a form sends two.
  const lines = holding("I keep bees.\nAnd hives.");
  assert.equal(sends(`${part("a", "I keep bees.\r\nAnd hives.")}--b--\r\n`, lines), true);
  assert.equal(sends(new URLSearchParams({ a: "I keep bees.\n\nHi" }).toString(), lines), false);
});

void test("a name with a space or a quote is found in each way a browser writes it", () => {
  const form = { names: ["first name", 'the "last" one'], values: [] };
  const empty: [string, string][] = form.names.map((name) => [name, ""]);
  assert.equal(sends(new URLSearchParams(empty).toString(), form), true);
  assert.equal(
    sends(`${part("first name", "")}${part("the %22last%22 one", "")}--b--`, form),
    true,
  );
});

void test("half an emoji in a field is read as the browser sends it, and stops no weighing", () => {
  const half = holding("Samira \ud83d");
  assert.equal(sends("a=1", half), false);
  assert.equal(sends(new URLSearchParams({ a: "Samira \ud83d" }).toString(), half), true);
  assert.equal(sends(JSON.stringify({ a: "Samira \ud83d" }), half), true);
});

void test("a request with two names of the form carries it, and one with the file field's name does not", () => {
  assert.equal(sends(`${part("first_name", "")}${part("email", "")}--b--`), true);
  assert.equal(sends('{"first_name":"","email":""}'), true);
  assert.equal(sends(`${part("resume", "a file")}--b--`), false);
});

const related = (text: string) =>
  `--b\r\nContent-Type: application/json\r\n\r\n${text}\r\n--b--\r\n`;

void test("a part of a request that names no field is read for the answers it holds", () => {
  assert.equal(sends(related('{"a":"Samira"}')), true);
  assert.equal(sends(related('{"first_name":"","email":""}')), true);
  assert.equal(sends("--b\r\nContent-Disposition: form-data; name=a\r\n\r\nSamira\r\n--b--"), true);
  assert.equal(sends(related('{"step":2}')), false);
});

void test("the name of a file and its address in a site's storage carry no answer", () => {
  assert.equal(sends('{"file":"Samira Haddad CV.pdf","type":"application/pdf"}'), false);
  assert.equal(carries({ url: `${URL}?key=uploads%2FSamira-CV.pdf&size=2048` }, FORM), false);
  // The words of the CV itself, sent as they are.
  assert.equal(sends("Samira\nsamira@example.com\nI keep bees."), false);
  const file = '--b\r\nContent-Disposition: form-data; name="f"; filename="Samira"\r\n\r\n';
  assert.equal(carries({ url: URL, body: [...body(file), {}, ...body("\r\n--b--")] }, FORM), false);
});

void test("two requests are built alike when they have the same fields, whatever each holds", () => {
  const shape = (text: string) => shapeOf({ url: URL, body: body(text) });
  assert.equal(shape('{"field":"a","value":"Samira"}'), shape('{"value":true,"field":"b"}'));
  assert.notEqual(shape('{"answers":["a","b"]}'), shape('{"answers":["a","b","c"]}'));
  assert.equal(shape('{"value":"Samira"}'), shape('{"agree":true}'));
  // A JSON text in the one field holds more of them.
  assert.equal(shape(new URLSearchParams({ all: '{"a":1,"b":2}' }).toString()), '["a","all","b"]');
  assert.equal(shape("words that are no form"), undefined);
  assert.equal(shapeOf({ url: URL }), undefined);
  assert.equal(shapeOf({ url: `${URL}?id=1`, body: body("words that are no form") }), undefined);
});

void test("a request with a file or words that did not come has no shape that is known", () => {
  const file = part('cv"; filename="cv.pdf', "words");
  assert.equal(shapeOf({ url: URL, body: body(`${file}--b--`) }), undefined);
  assert.equal(shapeOf({ url: URL, body: [...body('{"value":"Samira"}'), {}] }), undefined);
});

const given = (text: string, answer = "Samira") => gives({ url: URL, body: body(text) }, answer);

void test("an answer is given when a field holds that alone, in whichever case", () => {
  assert.equal(given('{"value":" SAMIRA "}'), true);
  assert.equal(given('{"value":"Samira of Aswan"}'), false);
  assert.equal(given('{"value":""}', " "), false);
});

void test("a long value is told with its name, as it may hold a form in a code", () => {
  const long = "a".repeat(41);
  const both = body(JSON.stringify({ code: long, value: "a".repeat(40) }));
  assert.deepEqual(longOf({ url: URL, body: both }), [`code=${long}`]);
});

// What a page asks its server with each answer it saves: a text of its own, the same every time.
const ASKS =
  "mutation KeepAnswer($form: String!, $path: String!) {\n  keep(form: $form) { path }\n}";
const longIn = (value: string) =>
  longOf({ url: URL, body: body(JSON.stringify({ value })) }).length;

const savesWith = (query: string) =>
  givesAlone(
    { url: URL, body: body(JSON.stringify({ query, value: "Mira Haddad" })) },
    "Mira Haddad",
    holding("Orchard Lane"),
  );

void test("a long value is no code when it is plain words, which are compared as they stand", () => {
  assert.equal(longIn(ASKS), 0);
  assert.equal(longIn(`${ASKS} ${"a".repeat(41)}`), 1);
  // Words written as numbers or signs are not read, however short each of them is.
  for (const coded of [String.raw`\u0633\u0645`, "%D8%B3%D9%85", "&#1587;&#1605;", "77 105 114 97"])
    assert.equal(longIn(`${ASKS} ${coded}`), 1);
  assert.equal(savesWith(ASKS), true);
  assert.equal(savesWith(`${ASKS} for one who lives at Orchard Lane`), false);
});

const mentioned = (text: string) => mentions({ url: URL, body: body(text) }, ["Samira", " "]);

void test("an answer is found among the other words of a field, in whichever case", () => {
  assert.equal(mentioned('{"all":"name: SAMIRA; town: Aswan"}'), true);
  assert.equal(mentioned(`${part("all", "name: Samira")}--b--`), true);
  assert.equal(mentioned('{"all":"town: Aswan"}'), false);
});

const STREET = "12 Mill Street";
/** Whether `text`, sent to `url`, is the form of a street just typed in a form that marks nothing. */
const isForm = (text: string, url = URL, typed = [STREET]) =>
  carries({ url, body: body(text) }, { names: ["street", "country"], values: [], typed });

void test("an answer typed in a form that marks nothing is looked up only as the one field a request has", () => {
  for (const look of ['{"q":"12 mill street "}', '{"q":["12 Mill Street"]}', "q=12+Mill+Street"])
    assert.equal(isForm(look), false, look);
  assert.equal(isForm(`${part("q", STREET)}--b--\r\n`), false);
  const inAddress = { url: `${URL}?q=12+Mill+Street` };
  assert.equal(carries(inAddress, { names: [], values: [], typed: [STREET] }), false);
  assert.equal(isForm('{"q":"Egypt","limit":5}'), false, "it does not carry the answer");
});

void test("an answer typed in a form that marks nothing waits with a second field of any kind", () => {
  const more = ['"again":"12 Mill Street"', '"file":7', '"news":true', '"token":"x1"', '"at":null'];
  for (const one of more) assert.equal(isForm(`{"q":"12 Mill Street",${one}}`), true, one);
  assert.equal(isForm("q=12+Mill+Street&q="), true);
  assert.equal(isForm('{"q":"12 Mill Street"}', `${URL}?v=2`), true, "one in the address");
});

void test("an answer typed in a form that marks nothing waits in words that are no form", () => {
  for (const text of [STREET, '{"q":"12 Mill Street"}\n{}', '{"at":{"q":"12 Mill Street"}}'])
    assert.equal(isForm(text), true, text);
  assert.equal(isForm('{"q":"12 Mill Street, Aswan"}'), true, "another answer stands with it");
  const file = { url: URL, body: [...body("q=12+Mill+Street"), {}] };
  assert.equal(carries(file, { names: [], values: [], typed: [STREET] }), true);
});
