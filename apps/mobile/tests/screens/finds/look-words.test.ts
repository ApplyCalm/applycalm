// What a search for jobs says of itself on the phone, in the words of the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TFunction } from "i18next";
import { recipientWords, aboutWords, leftOutWords } from "../../../src/screens/finds/job-words.ts";
import {
  endedWords,
  endWords,
  lookedWords,
  newsWords,
  rowLooked,
  rowStands,
  worksWords,
} from "../../../src/screens/finds/look-words.ts";
import { wordsIn } from "../../../src/words.ts";
import { job, look } from "../../finds/look-here.ts";

const { t }: { readonly t: TFunction } = wordsIn("en");
const NOW = { now: new Date(2026, 11, 28, 9).getTime(), language: "en" } as const;
const at = (day: number) => new Date(2026, 11, day, 20).toISOString();
const plain = (text: string | undefined) => text?.replaceAll(/[\u2066-\u2069\u200e\u200f]/g, "");

type More = Parameters<typeof look>[1];
const works = (more: More) => plain(worksWords(t, look([], more)));
const ends = (more: More) => endedWords(t, look([], more), NOW);
const out = (kind: "requires" | "unfit", what = "") =>
  job("1", { group: "out", why: { kind, what } });

void test("a search was looked at today, yesterday or on a day, or never", () => {
  assert.deepEqual(
    [at(28), at(27), at(3), null].map((when) => lookedWords(t, when, NOW)),
    ["Looked today", "Looked yesterday", "Looked on December 3", "No list read yet"],
  );
});

void test("a row says first that the search works, waits or stopped early", () => {
  const row = {
    id: "2",
    name: "Maps",
    site: "jobs.example.com",
    lookedAt: at(27),
    jobs: 3,
    fresh: 0,
    read: 1,
    missed: 0,
    pages: 0,
  };
  assert.equal(rowStands(t, { ...row, now: "reading" })?.text, "Looking now");
  assert.equal(rowStands(t, { ...row, now: "asks" })?.text, "Needs your yes");
  assert.equal(rowStands(t, { ...row, now: "ended", missed: 2 })?.text, "2 pages need a look");
  assert.equal(rowStands(t, { ...row, now: "found", early: true })?.text, "Stopped early");
  assert.equal(rowStands(t, { ...row, now: "found" }), undefined);
  assert.equal(
    plain(rowLooked(t, { ...row, now: "found" }, NOW)),
    "jobs.example.com · Looked yesterday",
  );
});

void test("a look at work says which page of how many", () => {
  assert.equal(works({ now: "ended", opening: true }), "Opening its page…");
  assert.equal(works({ now: "reading", at: 1, of: 1 }), "Looking again on jobs.example.com");
  assert.equal(works({ now: "reading", at: 2, of: 4 }), "Looking again, page 2 of 4");
});

void test("a look that ended says why, and whether the person goes on at the computer", () => {
  assert.equal(ends({}), undefined);
  assert.equal(ends({ refused: "needsYes" })?.there, true);
  const page = { title: "Jobs", site: "jobs.example.com", why: "needsYes" } as const;
  assert.equal(ends({ refused: "needsYes", missed: [page] }), undefined);
  assert.equal(ends({ refused: "ofLater" })?.title, "The pages were not looked at");
  assert.equal(ends({ now: "asks" })?.there, true);
  assert.equal(ends({ now: "cut" })?.title, "Stopped");
  assert.equal(ends({ now: "found", goesOn: "signIn" })?.there, true);
  assert.equal(ends({ now: "cut", problem: "usageLimit", resetsAt: at(28) })?.there, undefined);
  // The list says these itself.
  assert.equal(ends({ now: "found", goesOn: "more" }), undefined);
  assert.equal(ends({ now: "found", goesOn: "byHand" }), undefined);
  assert.match(endWords(t, { goesOn: "byHand" }) ?? "", /On your computer/);
  assert.equal(endWords(t, { goesOn: "seen" }), undefined);
});

void test("the news of a look counts what is new and not refused", () => {
  const round = { read: 1, remaining: 0, whole: true };
  const jobs = [job("1", { fresh: true }), job("2", { fresh: true, no: true }), job("3")];
  assert.equal(newsWords(t, look(jobs, { round })), "1 new job. The rest you have seen.");
  assert.equal(
    newsWords(t, look([job("3")], { round })),
    "No new jobs. You have seen all of these.",
  );
  assert.equal(
    newsWords(t, look([job("3")], { round: { ...round, whole: false } })),
    "No new jobs so far",
  );
  assert.equal(newsWords(t, look(jobs)), undefined);
});

void test("a job names what its list says, and that a pay is not stated once", () => {
  assert.equal(plain(aboutWords(t, job("1"), "en")), "Kestrel Maps · Berlin · Pay not stated");
  const silent = job("1", { missing: ["At least 60,000"], place: "" });
  assert.equal(plain(aboutWords(t, silent, "en")), "Kestrel Maps");
});

void test("the reasons of Left out stand once each, the most common first", () => {
  assert.deepEqual(
    leftOutWords(t, [out("unfit"), out("requires", "German"), out("requires", "German")]).map(
      plain,
    ),
    ["2 require German", "1 doesn’t fit"],
  );
});

void test("the person hears which company gets their profile", () => {
  assert.match(
    recipientWords(t, { provider: "claude", model: "claude/opus" }),
    /go to Anthropic, through Claude Code\.$/,
  );
  assert.match(recipientWords(t, { provider: "pi", model: "mistral/large" }), /go to mistral/);
  assert.match(recipientWords(t, { provider: "codex", model: null }), /your Codex account uses/);
});
