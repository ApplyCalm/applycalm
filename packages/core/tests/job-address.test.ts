// One job has one address on each look (ARCHITECTURE §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { goesOnFrom, jobAddress, jobAddresses, plainAddress } from "../src/job-address.ts";

const at = (path: string) => `https://a.example.com${path}`;
const cleaned = (...paths: readonly string[]) =>
  [...jobAddresses(new Map(paths.map((path, key) => [key, at(path)]))).values()].map((address) =>
    address.replace(at(""), ""),
  );

void test("what only follows the reader is no part of a job's address", () => {
  assert.equal(
    jobAddress(at("/v?jk=7&utm_source=x&refId=1&trackingId=2&trk=y&gclid=3")),
    at("/v?jk=7"),
  );
  assert.equal(plainAddress(at("/v?jk=7&utm_source=x&refId=1")), at("/v?jk=7&refId=1"));
  assert.equal(jobAddress(at("/#/job/7")), at("/#/job/7"));
  // Nothing to take off leaves it as the page wrote it.
  assert.equal(jobAddress(at("/v?q=a%20b")), at("/v?q=a%20b"));
  assert.equal(jobAddress("a role by hand"), "a role by hand");
});

void test("two links of a page that lead apart stay apart", () => {
  assert.deepEqual(cleaned("/v?refId=1&utm_medium=x", "/v?refId=2", "/v?jk=3&trk=y"), [
    "/v?refId=1",
    "/v?refId=2",
    "/v?jk=3",
  ]);
  const links = new Map([
    ["one", at("/v/7?refId=1")],
    ["two", at("/v/7?refId=2")],
  ]);
  assert.deepEqual(jobAddresses(links), links);
  assert.deepEqual(cleaned("/v/7?refId=1", "/v/7?refId=1&utm_source=x"), ["/v/7", "/v/7"]);
});

void test("a job site's mark stays where nothing else in the address tells the job", () => {
  assert.equal(jobAddress(at("/opening?refId=101")), at("/opening?refId=101"));
  assert.equal(jobAddress(at("/opening?refId=102&utm_source=x")), at("/opening?refId=102"));
  assert.equal(jobAddress(at("/opening/12?refId=101")), at("/opening/12"));
  assert.equal(jobAddress(at("/opening?gh_jid=12&refId=101")), at("/opening?gh_jid=12"));
  assert.equal(jobAddress(at("/list?refId=101#/opening/12")), at("/list#/opening/12"));
});

void test("a list goes on at an address that differs in small numbers alone", () => {
  const list = "https://jobs.example.com/search?q=maps";
  for (const next of [`${list}&page=2`, `${list}&start=25`, list])
    assert.ok(goesOnFrom(list, next), next);
  assert.ok(goesOnFrom(`${list}&page=2`, `${list}&page=3`));
  for (const other of [
    "https://jobs.example.com/search?q=atlas",
    "https://board.example.com/search?q=maps&page=2",
    "https://jobs.example.com/all?q=maps",
    // A longer number may name a place.
    `${list}&place=101282230`,
    `${list}&sort=new`,
    // Nor is every small number one of a page.
    `${list}&category=15`,
    "not an address",
  ])
    assert.ok(!goesOnFrom(list, other), other);
});

void test("a filter given twice is no filter that joins both", () => {
  const list = "https://jobs.example.com/search?tag=a&tag=b";
  assert.ok(goesOnFrom(list, list));
  assert.ok(goesOnFrom(list, `${list}&page=2`));
  assert.ok(!goesOnFrom(list, "https://jobs.example.com/search?tag=a+b"));
  assert.ok(!goesOnFrom(list, "https://jobs.example.com/search?tag=b&tag=a"));
});

void test("a filter left empty is the same as none", () => {
  const list = "https://jobs.example.com/search?q=maps";
  assert.ok(goesOnFrom(`${list}&location=`, `${list}&page=2`));
  assert.ok(goesOnFrom(list, `${list}&location=&page=2`));
  assert.ok(!goesOnFrom(`${list}&location=`, `${list}&location=Cairo&page=2`));
  assert.ok(!goesOnFrom(`${list}&location=Cairo`, `${list}&location=&page=2`));
});

void test("a search kept after the # is another list when it differs", () => {
  const list = "https://jobs.example.com/#/search?q=maps";
  assert.ok(goesOnFrom(list, list));
  assert.ok(!goesOnFrom(list, "https://jobs.example.com/#/search?q=atlas"));
});
