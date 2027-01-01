import assert from "node:assert/strict";
import { test } from "node:test";
import { linkIn } from "../../src/jobs/pasted-link.ts";

const JOB = "https://jobs.example.com/12?id=1&src=2#apply";

void test("a copied link is taken as it is", () => {
  assert.equal(linkIn(JOB), JOB);
  assert.equal(linkIn(`  ${JOB}\n`), JOB);
  assert.equal(linkIn("HTTP://jobs.example.com/12"), "HTTP://jobs.example.com/12");
});

void test("only the link is taken from a text that has one", () => {
  assert.equal(linkIn(`Look at this job: ${JOB}\nIt fits you.`), JOB);
  assert.equal(linkIn(`انظر إلى هذه الوظيفة ${JOB}، تناسبك`), JOB);
  assert.equal(linkIn(`The first (${JOB}). The second https://jobs.example.com/13`), JOB);
  assert.equal(linkIn(`“${JOB}”`), JOB);
});

void test("a bracket that is part of the link stays", () => {
  const link = "https://jobs.example.com/designer_(remote)";
  assert.equal(linkIn(link), link);
  assert.equal(linkIn(`(${link})`), link);
});

void test("a long run of punctuation after a job link still leaves the link", () => {
  assert.equal(linkIn(`See ${JOB}${".".repeat(100_000)}`), JOB);
  assert.equal(linkIn(`See (${JOB})${")]!".repeat(20_000)}`), JOB);
});

// A search that starts again at each space would take minutes here.
void test("a job link is found beside a long run of spaces", () => {
  const spaces = " ".repeat(400_000);
  assert.equal(linkIn(`${JOB}!${spaces}x`), JOB);
  assert.equal(linkIn(`x${spaces}${JOB}!`), JOB);
  assert.equal(linkIn(`${spaces}${JOB}!${spaces}`), `${JOB}!`);
});

void test("a text without a link gives none", () => {
  for (const text of ["", "Rana Example, 12 Sample Street", "jobs.example.com/12", "https://"])
    assert.equal(linkIn(text), undefined);
});

void test("a bracket that the link opened itself stays", () => {
  for (const link of [
    "https://jobs.example.com/roles?filter[open]",
    "https://jobs.example.com/roles/{all}",
    "https://jobs.example.com/roles_(open)",
  ])
    for (const text of [`See ${link}`, `See ${link}.`, `See (${link})`, `See [${link}]`])
      assert.equal(linkIn(text), link, text);
});

void test("a link copied by itself keeps the sign it ends with", () => {
  for (const end of ["Engineer!", "Who?", "Inc.", "a,b,", "(remote))", "o'"]) {
    const link = `https://jobs.example.com/${end}`;
    assert.equal(linkIn(link), link);
    assert.equal(linkIn(`\n ${link}\t`), link);
    assert.notEqual(linkIn(`Look: ${link}`), link);
  }
});

/** Built from their numbers, as nobody can tell some of them apart here, or see them at all. */
const sign = (code: number) => String.fromCodePoint(code);

void test("a link ends at a bracket, a quote or a sentence mark of another script", () => {
  // Corner brackets, wide brackets and quotes, full stops, commas and questions of China, Japan,
  // India, Ethiopia and Armenia, and the Arabic ones.
  const marks = [
    0x300c, 0x300d, 0xff08, 0xff09, 0x3010, 0x3011, 0xff02, 0x201e, 0x3002, 0xff0e, 0x3001, 0xff0c,
    0xff01, 0xff1f, 0x0964, 0x1362, 0x0589, 0x060c, 0x061b, 0x061f, 0x06d4, 0x2026,
  ];
  for (const code of marks) {
    const name = code.toString(16);
    assert.equal(linkIn(`${JOB}${sign(code)}`), JOB, name);
    assert.equal(linkIn(`${JOB}.${sign(code)}`), JOB, name);
    assert.equal(linkIn(`${sign(code)}${JOB}${sign(code)}12`), JOB, name);
  }
});

void test("a link ends at a space or a direction mark that nobody sees", () => {
  // The marks of both directions, their isolates and embeddings, joiners, a byte order mark, and
  // the no-break and the wide space.
  const unseen = [
    0x200e, 0x200f, 0x061c, 0x2066, 0x2067, 0x2068, 0x2069, 0x202a, 0x202b, 0x202c, 0x200b, 0x2060,
    0xfeff, 0x00a0, 0x3000,
  ];
  for (const code of unseen) {
    const name = code.toString(16);
    assert.equal(linkIn(`${JOB}${sign(code)}`), JOB, name);
    assert.equal(linkIn(`${sign(code)}${JOB}!${sign(code)}`), `${JOB}!`, name);
    assert.equal(linkIn(`${JOB}${sign(code)}x`), JOB, name);
  }
});

void test("a name in another script and an apostrophe inside the link stay", () => {
  const link = `https://jobs.example.com/women${sign(0x2019)}s-shop/${sign(0x5bff)}${sign(0x53f8)}`;
  assert.equal(linkIn(link), link);
  assert.equal(linkIn(`${sign(0x2018)}${JOB}${sign(0x2019)}`), JOB);
});
