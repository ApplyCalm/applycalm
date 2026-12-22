import assert from "node:assert/strict";
import { test } from "node:test";
import { carries } from "../src/given.ts";

// Made-up answers of one form, as the read of its fields gives them.
const FORM = { names: ["first_name", "email", "resume"], values: ["Samira", "samira@example.com"] };

const part = (name: string, value: string): string =>
  `--b\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;

void test("a request that holds an answer of the form carries it, however the page writes it", () => {
  assert.equal(carries(`&${part("a", "Samira")}--b--&&`, FORM), true);
  assert.equal(carries('&{"a":"samira@example.com"}&&', FORM), true);
  assert.equal(carries("&a=samira%40example.com&&", FORM), true);
  assert.equal(carries("&&a=Samira+Haddad&", { names: [], values: ["Samira Haddad"] }), true);
});

void test("a request with two names of the form carries it, and one with the file field's name does not", () => {
  assert.equal(carries(`&${part("first_name", "")}${part("email", "")}--b--&&`, FORM), true);
  assert.equal(carries('&{"first_name":"","email":""}&&', FORM), true);
  assert.equal(carries(`&${part("resume", "a file")}--b--&&`, FORM), false);
});

void test("the name of a file and its address in a site's storage carry no answer", () => {
  assert.equal(carries('&{"file":"Samira Haddad CV.pdf","type":"application/pdf"}&&', FORM), false);
  assert.equal(carries("&&key=uploads%2FSamira-CV.pdf&size=2048&", FORM), false);
});
