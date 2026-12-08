// What the message box of a new application starts (ARCHITECTURE §5, step 1): a link's run, a
// search for a company and role, or nothing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { SentLinkSchema } from "../../src/shared/job.ts";
import { SENT_MAX, sentJob } from "../../src/shared/sent-job.ts";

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
