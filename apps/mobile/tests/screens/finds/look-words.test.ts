// What a search for jobs says of itself on the phone, in the words of the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TFunction } from "i18next";
import {
  aboutWords,
  filterWords,
  leftOutWords,
  reasonWords,
  recipientWords,
} from "../../../src/screens/finds/job-words.ts";
import {
  endedWords,
  endWords,
  lookedWords,
  missedWords,
  newsOutWords,
  newsWords,
  notAnewWords,
  rowLooked,
  rowStands,
  startedWords,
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

void test("a list of followed employers has no page, and says when it was looked at all the same", () => {
  const theirs = {
    id: "3",
    name: "New jobs",
    site: null,
    now: "compared",
    jobs: 3,
    fresh: 1,
  } as const;
  const row = { ...theirs, read: 0, missed: 0, pages: 0 };
  assert.equal(rowLooked(t, { ...row, lookedAt: at(28) }, NOW), "Looked today");
  assert.equal(rowLooked(t, { ...row, lookedAt: null }, NOW), "No list read yet");
  const counts = { good: 0, look: 0, open: 3, out: 0 };
  assert.equal(
    works({ now: "comparing", site: null, counts }),
    "Comparing 3 jobs with your profile",
  );
  // Its last job is compared, and there is no site to name.
  const none = { ...counts, open: 0 };
  assert.equal(
    works({ now: "comparing", site: null, counts: none }),
    "Comparing 0 jobs with your profile",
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
  const page = { id: "4", title: "Jobs", site: "jobs.example.com", why: "needsYes" } as const;
  assert.equal(ends({ refused: "needsYes", missed: [page] }), undefined);
  // A page that asks for a password says nothing of the yes.
  assert.equal(ends({ refused: "needsYes", missed: [{ ...page, why: "signIn" }] })?.there, true);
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

/** What a look that was cut short says: its title, its help and where the person goes on. */
const cut = (problem: string | null, more: More = {}) => {
  const { title, help, there, profile } = ends({ now: "cut", problem, ...more }) ?? {};
  return { title, help, on: profile ? "profile" : there ? "computer" : "here" };
};

void test("each cause an AI has for stopping has its own words and its own way on", () => {
  const titles = ["cliSignedOut", "codexMissing", "serverName", "piFailed", "noAnswer", "stopped"];
  assert.equal(new Set(titles.map((problem) => cut(problem).title)).size, titles.length);
  assert.match(cut("signedOut").help ?? "", /press Sign in\. After that, press Look again\.$/);
  assert.equal(cut("signedOut").on, "computer");
  assert.deepEqual(cut("aWordOfLater"), cut("stopped"));
  assert.equal(cut("stopped").help, "What was found so far is kept. Press Look again to go on.");
  assert.equal(cut("stopped").on, "here");
});

void test("a search with no page read, or that searched the web, never names Look again", () => {
  const own = ["signedOut", "cliMissing", "folderUnusable", "cliFailed", "noAnswer", "stopped"];
  for (const problem of [...own, "usageLimit", null])
    for (const more of [{ again: false }, { searched: true }] as const) {
      const said = cut(problem, more);
      assert.doesNotMatch(said.help ?? "", /Look again/, String(problem));
      assert.equal(said.on, "computer", String(problem));
    }
  const web = { searched: true, again: true } as const;
  assert.equal(cut("offline", web).title, "Your computer had no internet connection");
  assert.match(
    cut("noSearch", web).help ?? "",
    /OpenCode\. After that, search again in ApplyCalm on your computer\.$/,
  );
  assert.equal(cut("searchKey", web).title, "The search was stopped");
  assert.equal(ends({ now: "noPages", problem: "noResults", ...web })?.there, true);
});

void test("with the last page taken off, nothing names the Look again that is not there", () => {
  for (const goesOn of ["away", "taken", "signIn"] as const) {
    assert.match(ends({ goesOn })?.help ?? "", /press Look again/i, goesOn);
    const last = ends({ goesOn, again: false });
    assert.doesNotMatch(last?.help ?? "", /Look again/, goesOn);
    assert.equal(last?.there, true, goesOn);
  }
  // What came of the last press on it is over with it.
  for (const refused of ["busy", "away", "failed", "needsYes"])
    assert.equal(ends({ refused, again: false }), undefined, refused);
});

void test("a way on at the computer names the computer in its own sentence", () => {
  for (const [language, computer] of [
    ["en", /your computer/],
    ["ar", /حاسوبك/],
  ] as const) {
    const say: TFunction = wordsIn(language).t;
    for (const words of [
      say("finds.then.search"),
      say("finds.then.there"),
      say("finds.go.search"),
      say("finds.go.there"),
    ])
      assert.match(words, computer);
  }
});

void test("a search on show that the computer gives no more says why", () => {
  assert.equal(notAnewWords(t, undefined), undefined);
  assert.equal(notAnewWords(t, "gone"), undefined);
  assert.equal(notAnewWords(t, "failed")?.again, true);
  const old = notAnewWords(t, "updateComputer");
  // Asking again brings nothing before the update.
  assert.equal(old?.again, false);
  assert.match(old?.text ?? "", /needs an update.*Update it, then open this app again\.$/);
});

void test("a profile with no work leads to My profile on this phone", () => {
  const said = ends({ now: "found", problem: "noProfile" });
  assert.deepEqual([said?.profile, said?.there], [true, undefined]);
});

const limit = (resetsAt: string | null) => plain(cut("usageLimit", { resetsAt }).help) ?? "";
void test("a limit says when it resets as an application does", () => {
  assert.match(
    limit(at(28)),
    /The limit resets today at 8:00\sPM\. After that, press Look again\.$/,
  );
  assert.match(limit(at(29)), /The limit resets on December 29 at 8:00\sPM\./);
  assert.match(limit(at(27)), /^The limit has reset\. Press Look again/);
  assert.match(limit(null), /^Wait until the limit resets\./);
});

void test("a web search says when it began", () => {
  const search = look([], { now: "searching", lookedAt: at(28), searched: true });
  assert.match(startedWords(t, search, "en") ?? "", /^Started at 8:00\sPM$/);
  assert.equal(startedWords(t, look([], { now: "reading" }), "en"), undefined);
});

void test("the news says how many of the new jobs are in Left out", () => {
  const round = { read: 1, remaining: 0, whole: true };
  const jobs = [
    job("1", { fresh: true }),
    job("2", { fresh: true, group: "out" }),
    job("3", { fresh: true, group: "out", no: true }),
    job("4"),
  ];
  assert.equal(newsOutWords(t, look(jobs, { round })), "1 of the new jobs is in “Left out”.");
  assert.equal(newsOutWords(t, look(jobs)), undefined);
  assert.equal(newsOutWords(t, look([job("1", { fresh: true })], { round })), undefined);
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

void test("a job in Left out says why, but not where its gap or the person's no says it", () => {
  const why = (kind: "against" | "silent" | "requires" | "mentions" | "unfit" | "saidNo") =>
    plain(reasonWords(t, { kind, what: "German" }));
  assert.equal(why("against"), "Doesn’t match: German");
  assert.equal(why("silent"), "Doesn’t mention German");
  assert.equal(why("requires"), "Requires German");
  assert.equal(why("mentions"), "Mentions German");
  assert.deepEqual(
    [why("unfit"), why("saidNo"), reasonWords(t, undefined)],
    [undefined, undefined, undefined],
  );
});

void test("what a list is sorted by reads as the person chose it", () => {
  const label = "a visa";
  assert.equal(filterWords(t, { wish: "Close to a station" }), "Close to a station");
  assert.equal(plain(filterWords(t, { label, keep: "only" })), "Only jobs with a visa");
  assert.equal(plain(filterWords(t, { label, keep: "plus" })), "Not required: a visa");
  assert.equal(plain(filterWords(t, { label, keep: "out" })), "Without a visa");
});

void test("each reason for a page that was not read has words of its own", () => {
  const reasons = [
    "signIn",
    "needsYes",
    "keptOff",
    "notOpened",
    "noTab",
    "unreadable",
    "private",
    "noList",
  ] as const;
  const said = reasons.map((why) => missedWords(t, why));
  assert.equal(new Set(said).size, reasons.length);
  assert.match(said[0] ?? "", /password.*on your computer/);
});

void test("a search that found nothing to read says so, and goes on at the computer", () => {
  assert.equal(ends({ now: "noPages" })?.title, "The search found no pages");
  assert.equal(ends({ now: "cut", problem: "noList" })?.title, "No jobs found on the page");
  for (const more of [{ now: "noPages" }, { now: "cut", problem: "noList" }] as const)
    assert.equal(ends(more)?.there, true);
});
