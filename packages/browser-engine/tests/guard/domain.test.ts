// Which sites count as one company's. That Chromium shares no cookie under an end of the list is
// tested in apps/desktop/tests/e2e/acts-apart.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { domainAt } from "../../src/guard/domain.ts";

const domains = (addresses: readonly string[]) => addresses.map(domainAt);

void test("the sites of one company have one end", () => {
  const addresses = [
    "https://example.com/jobs",
    "https://jobs.example.com/apply?id=1",
    "https://eu.jobs.example.com:8443/",
    "http://apply.example.com./",
  ];
  assert.deepEqual([...new Set(domains(addresses))], ["example.com"]);
  const british = [
    "https://example.co.uk/",
    "https://jobs.example.co.uk/",
    "http://a.b.example.co.uk.",
  ];
  assert.deepEqual([...new Set(domains(british))], ["example.co.uk"]);
});

void test("two companies under the same end of a country are two", () => {
  const addresses = [
    "https://one.co.uk/",
    "https://two.co.uk/",
    "https://careers.one.com.sa/",
    "https://two.com.sa/",
    "https://jobs.one.gov.ae/",
    "https://www.one.or.jp/",
    "https://empleo.one.gob.mx/",
  ];
  assert.deepEqual(domains(addresses), [
    "one.co.uk",
    "two.co.uk",
    "one.com.sa",
    "two.com.sa",
    "one.gov.ae",
    "one.or.jp",
    "one.gob.mx",
  ]);
});

void test("an end that only looks like a country's stays one company's", () => {
  // "co.fr" and "com.example" are names anyone can hold, whose sites share their cookies.
  assert.deepEqual(domains(["https://one.co.fr/", "https://two.co.fr/"]), ["co.fr", "co.fr"]);
  assert.deepEqual(domains(["https://one.com.example/"]), ["com.example"]);
  assert.deepEqual(domains(["https://co.uk/", "https://www.uk.co/"]), ["co.uk", "uk.co"]);
});

void test("an address in numbers and one that is no web page are as before", () => {
  assert.deepEqual(domains(["http://127.0.0.1:4100/form", "http://localhost/"]), [
    "0.1",
    "localhost",
  ]);
  assert.deepEqual(domains(["about:blank", "data:text/html,one.co.uk"]), [undefined, undefined]);
});
