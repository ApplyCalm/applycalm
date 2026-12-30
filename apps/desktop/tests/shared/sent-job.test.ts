// What the message box of a new application starts (ARCHITECTURE §5, step 1): a link's run, a
// search for a company and role, or nothing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { SentLinkSchema } from "../../src/shared/job.ts";
import {
  LINKS_MAX,
  mostSent,
  SENT_LINKS_MAX,
  SENT_MAX,
  sentJob,
  SentJobsSchema,
  startable,
} from "../../src/shared/sent-job.ts";

// Made-up data only (AGENTS.md, rule 8).
void test("an address the browser may open is a link, as the tab would open it", () => {
  assert.deepEqual(sentJob(" https://orchard-lane.example/careers/support "), {
    kind: "link",
    link: "https://orchard-lane.example/careers/support",
  });
  assert.deepEqual(sentJob("orchard-lane.example/careers"), {
    kind: "link",
    link: "https://orchard-lane.example/careers",
  });
});

void test("words that are no address are a company and role to search for, trimmed", () => {
  for (const words of ["Orchard Lane, support engineer", "Mozilla", "مهندس دعم في أورتشارد لين"])
    assert.deepEqual(sentJob(` ${words}\n`), { kind: "words", words });
  // Words around an address are words: the search reads them, and the tab opens nothing of them.
  const around = "the support job at https://orchard-lane.example/careers";
  assert.deepEqual(sentJob(around), { kind: "words", words: around });
});

void test("one word with a scheme the browser may not open starts nothing, nor does nothing", () => {
  for (const sent of [
    "file:///Users/rana/cv.pdf",
    "javascript:alert(1)",
    "mailto:jobs@orchard-lane.example",
    "https://rana:secret@orchard-lane.example/careers",
    "",
    "  \n",
  ])
    assert.deepEqual(sentJob(sent), { kind: "none" });
});

void test("text longer than the app takes from the box starts nothing, at exactly its limit it does", () => {
  const word = "support ";
  const longest = word
    .repeat(SENT_MAX / word.length)
    .trimEnd()
    .padEnd(SENT_MAX, "s");
  assert.equal(longest.length, SENT_MAX);
  assert.equal(sentJob(longest).kind, "words");
  assert.deepEqual(sentJob(`${longest}s`), { kind: "none" });
  assert.ok(Schema.is(SentLinkSchema)(longest));
  assert.ok(!Schema.is(SentLinkSchema)(`${longest}s`));
});

const LINKS = [1, 2, 3].map((job) => `https://orchard-lane.example/jobs/${job}`);

/** What a list with `links` alone is. */
const listOf = (links: readonly string[], more: object = {}) => ({
  kind: "links",
  links,
  twice: 0,
  leftOut: 0,
  ...more,
});

void test("links on lines of their own are one job each, in their order", () => {
  assert.deepEqual(sentJob(`\n${LINKS.join("\n\n")}\r\n`), listOf(LINKS));
});

void test("a list as people paste it keeps each address whole, without the marks around it", () => {
  const [one = "", two = "", three = ""] = LINKS;
  for (const pasted of [
    [`1) ${one}`, `2) ${two}`, `3.${three}`],
    [`- [Support engineer](${one})`, `* [${two}](${two})`, `**${three}**`],
    [`${one},`, `${two}, `, `Apply at ${three}.`],
    [`${one}،`, `${two}؛`, `\u2068${three}\u2069`],
    [`${one}<${one}>`, `Careers <${two}>`, `(${three})`],
    [`[${one}]`, `${two}؟`, `\`${three}\``],
    [`Orchard Lane\thttps://orchard-lane.example\t${one}`, two, three],
  ])
    assert.deepEqual(sentJob(pasted.join("\n")), listOf(LINKS), pasted[0]);
  const bracket = "https://orchard-lane.example/jobs/baker_(night)?tags[]=new";
  assert.deepEqual(sentJob(`${bracket}\n${one}`), listOf([bracket, one]));
});

void test("a link whose text is an address of its own is one job, at the address a person reads", () => {
  const [one = "", two = "", three = ""] = LINKS;
  const mail = "https://mail.example/redirect/42";
  const pasted = [`[${one}](${mail})`, `${two}<${mail}>`, three].join("\n");
  assert.deepEqual(sentJob(pasted), listOf(LINKS));
  // The home page of a company as the text says less than the job's page under it.
  const home = `[https://orchard-lane.example](${one})\n${two}`;
  assert.deepEqual(sentJob(home), listOf([one, two]));
});

void test("times, years, list numbers and names with a dot among the links are no jobs", () => {
  const chat = ["10:42", LINKS[0], "2026", "Node.js", LINKS[1], "1."].join("\n");
  assert.deepEqual(sentJob(chat), listOf(LINKS.slice(0, 2), { leftOut: 4 }));
  const posting = `Support engineer\nNode.js\n2026\n${LINKS[0]}`;
  assert.deepEqual(sentJob(posting), { kind: "words", words: posting });
});

void test("a link there twice is one job, and a line with no link is counted as left out", () => {
  const lines = ["Jobs I like", LINKS[0], LINKS[1], LINKS[0], "file:///Users/rana/cv.pdf"];
  assert.deepEqual(sentJob(lines.join("\n")), listOf(LINKS.slice(0, 2), { twice: 1, leftOut: 2 }));
  // Still a list, so what takes one address alone refuses it.
  assert.deepEqual(
    sentJob(`Jobs I like\n${LINKS[0]}\n${LINKS[0]}`),
    listOf(LINKS.slice(0, 1), { twice: 1, leftOut: 1 }),
  );
});

/** `count` different links, each as long as one may be. */
const many = (count: number) =>
  Array.from({ length: count }, (_, job) =>
    `https://orchard-lane.example/${job}?`.padEnd(SENT_MAX, "a"),
  );

void test("a hundred of the longest links go at once, and not one more", () => {
  const list = many(LINKS_MAX).join("\r\n");
  assert.deepEqual(sentJob(list), listOf(many(LINKS_MAX)));
  assert.ok(Schema.is(SentJobsSchema)(list));
  assert.equal(mostSent(list), SENT_LINKS_MAX);
  assert.equal(mostSent("support engineer"), SENT_MAX);
  const over = LINKS_MAX + 1;
  const short = Array.from({ length: over }, (_, job) => `https://orchard-lane.example/${job}`);
  assert.deepEqual(sentJob(short.join("\n")), { kind: "tooMany", found: over });
  const tooLong = `https://orchard-lane.example/${"a".repeat(SENT_MAX)}`;
  assert.deepEqual(sentJob([...LINKS, tooLong].join("\n")), listOf(LINKS, { leftOut: 1 }));
});

void test("Send is on only for what starts something, and off for a list that is too long", () => {
  const short = Array.from({ length: LINKS_MAX + 1 }, (_, job) => `orchard-lane.example/${job}`);
  const over = short.map((link) => `https://${link}`).join("\n");
  for (const links of [true, false]) {
    assert.equal(startable(LINKS.join("\n"), links), true);
    assert.equal(startable(LINKS[0] ?? "", links), true);
    assert.equal(startable(over, links), false);
    assert.equal(startable("  ", links), false);
  }
  assert.equal(startable("Orchard Lane, support engineer", false), true);
  assert.equal(startable("Orchard Lane, support engineer", true), false);
});
