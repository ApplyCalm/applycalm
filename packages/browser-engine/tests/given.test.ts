import assert from "node:assert/strict";
import { test } from "node:test";
import { carries } from "../src/given.ts";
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
