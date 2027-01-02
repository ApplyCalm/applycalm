// What the review of a new CV says on the phone: when something was, what an entry is called, what
// keeps Save from a field, and what the person changed. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIELD } from "@applycalm/core/import-fields";
import type { ReviewEntry, ReviewGroup } from "@applycalm/core/import-review";
import type { TFunction } from "i18next";
import { changed, draftOf, fieldsIn } from "../../../src/jobs/new-cv-draft.ts";
import {
  changedNames,
  endAskWords,
  entryName,
  entryTime,
  jobTime,
  problemWords,
  theirWords,
} from "../../../src/screens/new-cv/review-words.ts";
import { wordsIn } from "../../../src/words.ts";
import { REVIEW, review } from "../../jobs/new-cv-here.ts";

const { t }: { readonly t: TFunction } = wordsIn("en");
const plain = (text = "") => text.replaceAll(/[\u2066-\u2069\u200e\u200f]/g, "");
const none = () => "";
const of = (fields: Readonly<Record<string, string>>) => (name: string) => fields[name] ?? "";
const entry = (more: Partial<ReviewEntry>): ReviewEntry => ({
  id: "one",
  type: "education",
  title: "BA in Design",
  text: "",
  skills: [],
  files: [],
  ...more,
});
const job = (more: Partial<ReviewGroup> = {}): ReviewGroup => ({
  org: "Orchard Lane",
  role: "Engineer",
  from: "2021-03",
  to: null,
  known: false,
  entries: [],
  ...more,
});

void test("a job says its months, and one that goes on says so", () => {
  assert.match(plain(jobTime(t, job(), none, "en")), /^Since Mar 2021$/u);
  assert.match(
    plain(jobTime(t, job({ from: "2019", to: "2021-03" }), none, "en")),
    /2019.*Mar 2021/u,
  );
});

void test("an end the person has to give stands beside the start once they gave it", () => {
  const own = entry({ type: "role", from: "2021-03", to: null, askedEnd: "2019" });
  const asked = job({ entries: [own] });
  assert.equal(plain(jobTime(t, asked, none, "en")), "Mar 2021");
  assert.match(
    plain(jobTime(t, asked, of({ [FIELD.entryEnd("one")]: "now" }), "en")),
    /^Since Mar 2021$/u,
  );
  const year = of({ [FIELD.entryEnd("one")]: "other", [FIELD.entryEndYear("one")]: "2023" });
  assert.match(plain(jobTime(t, asked, year, "en")), /Mar 2021.*2023/u);
  const half = of({ [FIELD.entryEnd("one")]: "other", [FIELD.entryEndYear("one")]: "20" });
  assert.equal(plain(jobTime(t, asked, half, "en")), "Mar 2021");
});

void test("the question about an end names the entry and both dates that can't be right", () => {
  const study = entry({ from: "2021-03", to: "2019", askedEnd: "2019" });
  const asks = plain(endAskWords(t, study, "BA in Design", "en"));
  assert.match(asks, /BA in Design began in Mar 2021 and ended before that, in 2019\./u);
});

void test("a study says its years, and a certificate the day it was given with no now", () => {
  const study = entry({ from: "2015", to: "2018" });
  assert.match(plain(entryTime(t, study, none, "en")), /2015.*2018/u);
  const certificate = entry({ type: "certification", from: "2020-05", to: null });
  assert.equal(plain(entryTime(t, certificate, none, "en")), "May 2020");
  assert.equal(entryTime(t, entry({}), none, "en"), undefined);
});

void test("an entry is called as the person wrote it, and as the file does while the name is empty", () => {
  const row = { group: job(), entry: entry({}) };
  assert.equal(entryName(t, row, of({ [FIELD.entryName("one")]: "BA Design" })), "BA Design");
  assert.equal(entryName(t, row, of({ [FIELD.entryName("one")]: "  " })), "BA in Design");
  const own = { group: job(), entry: entry({ type: "role", title: "Engineer" }) };
  assert.match(plain(entryName(t, own, none)), /Engineer/u);
});

void test("what is too long or too many says the limit", () => {
  for (const over of ["text", "line", "lines", "skill", "skills"] as const)
    assert.match(problemWords(t, { over, max: 1000 }, "en"), /1,000/u, over);
});

void test("an end that goes on says so, and a text with the same word stands as it is", () => {
  assert.equal(theirWords(t, "end", "now"), t("newCv.review.goesOn"));
  assert.equal(theirWords(t, "text", "now"), "now");
});

void test("what was changed is named once each, and an entry by its own name", () => {
  const given = review("a.2", {
    review: { ...REVIEW, whole: { links: ["https://rana.example/maps"], held: [] } },
  });
  const draft = [
    ["cv-0-name", "Front desk"],
    ["contact-email", ""],
    ["link-https://rana.example/maps", ""],
    ["entry-help-name", "Help centre"],
    ["entry-help-text", "Wrote it."],
  ].reduce((now, [name = "", value = ""]) => changed(now, name, value), draftOf(given));
  const names = changedNames(t, draft, of(fieldsIn(draft)));
  assert.deepEqual(names, [
    t("newCv.review.cvName"),
    t("profile.email"),
    t("profile.links"),
    "Help centre",
  ]);
  // What the computer changed too is a part of it.
  const both = { ...draft, theirs: { "entry-help-text": "Wrote more." } };
  assert.deepEqual(changedNames(t, both, of(fieldsIn(both)), both.theirs), ["Help centre"]);
});
