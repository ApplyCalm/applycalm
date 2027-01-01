// What the page says of the pages a web search listed (ARCHITECTURE §6.6). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canLookAgain,
  comparedTheirs,
  gaveJobs,
  lookedAgain,
  nextPage,
  nothingNew,
  readNone,
  roundOf,
  rowsHavePage,
  searchEnded,
  showsPages,
  unreadIn,
  waitingIn,
} from "../../../src/renderer/find/page-list.ts";
import type { FoundJob, ListedPage } from "../../../src/shared/find-jobs.ts";

const page = (id: string, given: Partial<ListedPage> = {}): ListedPage => ({
  id,
  title: `Openings ${id}`,
  site: "jobs.example.com",
  why: "",
  jobs: null,
  last: false,
  signIn: false,
  own: false,
  trouble: null,
  goesOn: null,
  inLook: false,
  ...given,
});

void test("the page to read next is the first unread one that asks for no password", () => {
  const pages = [page("1", { signIn: true }), page("2"), page("3", { jobs: 4 }), page("4")];
  assert.equal(nextPage(pages)?.id, "2");
  assert.equal(nextPage([page("1", { signIn: true }), page("3", { jobs: 0 })]), undefined);
  assert.equal(unreadIn(pages), 3);
});

void test("the new jobs of a listed page are told by its title", () => {
  const read = {
    found: 2,
    searched: false,
    stage: "done",
    againOf: null,
    follows: false,
    goesOn: "end",
  } as const;
  const pages = [page("1"), page("2", { jobs: 3, last: true })];
  assert.deepEqual(gaveJobs({ ...read, pages }), { title: "Openings 2", count: 2 });
  // The only page, which the person opened by themselves, is no row. A new search counts pages, and
  // a look again the new jobs of all of them.
  const own = [page("1", { jobs: 2, last: true, own: true })];
  assert.equal(gaveJobs({ ...read, pages: own }), undefined);
  assert.equal(gaveJobs({ ...read, pages, againOf: 2 }), undefined);
  assert.equal(gaveJobs({ ...read, pages, searched: true }), undefined);
  assert.equal(gaveJobs({ ...read, pages, found: 0 }), undefined);
  // Those of followed employers came after it, and from no page.
  assert.equal(gaveJobs({ ...read, pages, follows: true, goesOn: null }), undefined);
  assert.ok(gaveJobs({ ...read, pages, follows: true }));
});

void test("a comparison of employers' jobs says what it found, and a page or a search what they did", () => {
  const theirs = {
    follows: true,
    stage: "done",
    againOf: null,
    goesOn: null,
    searched: false,
  } as const;
  assert.ok(comparedTheirs(theirs));
  assert.ok(!comparedTheirs({ ...theirs, follows: false }));
  assert.ok(!comparedTheirs({ ...theirs, stage: "judging" }));
  assert.ok(!comparedTheirs({ ...theirs, againOf: 1 }));
  assert.ok(!comparedTheirs({ ...theirs, goesOn: "end" }));
  assert.ok(!comparedTheirs({ ...theirs, searched: true }));
});

const shows = (...pages: ListedPage[]) => ({ stage: "done", againOf: null, pages }) as const;

void test("a page the person opened by themselves stands with the others, and alone in the head", () => {
  const own = page("1", { jobs: 2, last: true, own: true });
  assert.ok(!showsPages(shows(own)));
  assert.ok(!rowsHavePage(shows(own)));
  assert.ok(showsPages(shows(own, page("2"))));
  assert.ok(showsPages(shows(page("2"))));
});

void test("the only page of a search stands there too once it waits for the person", () => {
  const own = page("1", { jobs: 2, last: true, own: true, trouble: "needsYes" });
  assert.ok(showsPages(shows(own)));
  assert.equal(waitingIn(shows(own)), 1);
  // What came of a look again says it in a card of its own.
  assert.equal(waitingIn({ ...shows(own), againOf: 1 }), 0);
});

void test("a page an organisation keeps the agent off waits for nothing the person can do", () => {
  const keptOff = page("1", { jobs: 2, trouble: "keptOff" });
  assert.equal(waitingIn(shows(keptOff)), 0);
  assert.equal(waitingIn(shows(keptOff, page("2", { jobs: 1, trouble: "noList" }))), 1);
});

void test("a search can be looked at again once a page of it was read", () => {
  assert.ok(!canLookAgain({ pages: [page("1")] }));
  assert.ok(canLookAgain({ pages: [page("1"), page("2", { jobs: 0 })] }));
});

void test("a look again says how it ended until the next step", () => {
  assert.ok(lookedAgain({ stage: "done", againOf: 2 }));
  assert.ok(!lookedAgain({ stage: "done", againOf: null }));
  assert.ok(!lookedAgain({ stage: "reading", againOf: 2 }));
});

void test("a look again that read no page says so, and one that read any does not", () => {
  const missed = page("1", { jobs: 2, inLook: true, trouble: "unreadable" });
  const seen = page("2", { jobs: 2, inLook: true, goesOn: "seen" });
  assert.ok(readNone({ stage: "done", againOf: 1, pages: [missed] }));
  assert.ok(!readNone({ stage: "done", againOf: 2, pages: [missed, seen] }));
  // A comparison alone looks at none.
  assert.ok(!readNone({ stage: "done", againOf: null, pages: [missed] }));
});

void test("what came of a look counts its own pages alone", () => {
  const seen = page("1", { jobs: 2, inLook: true, goesOn: "seen" });
  const pages = [
    seen,
    page("2", { jobs: 2, inLook: true, trouble: "notOpened" }),
    page("3", { jobs: 2, inLook: true, signIn: true }),
    // This trouble is of an earlier look, and this one did not come to it.
    page("4", { jobs: 2, trouble: "notOpened" }),
  ];
  const { missed, ...round } = roundOf({ pages, againOf: 4 });
  assert.deepEqual(
    missed.map(({ id }) => id),
    ["2", "3"],
  );
  assert.deepEqual(round, { read: 1, remaining: 1, whole: false });
  assert.ok(roundOf({ pages: [seen], againOf: 1 }).whole);
  // The person used it, or a password stood before its end.
  const taken = roundOf({ pages: [{ ...seen, goesOn: "taken" }], againOf: 1 });
  assert.deepEqual([taken.remaining, taken.whole], [1, false]);
  const cut = roundOf({ pages: [{ ...seen, goesOn: "signIn" }, seen], againOf: 2 });
  assert.deepEqual([cut.remaining, cut.whole], [0, false]);
});

const job: FoundJob = {
  id: "1",
  title: "Map Editor",
  company: "",
  place: "",
  pay: "",
  wishes: {},
  facts: [],
  verdict: null,
  fits: null,
  gap: null,
  cv: null,
  application: null,
  came: null,
  no: false,
  fresh: false,
  sites: [],
  employer: "none",
};

void test("nothing is new only once the person has seen what an earlier look found too", () => {
  const pages = [page("1", { jobs: 1, inLook: true, goesOn: "seen" })];
  const ended = { stage: "done", againOf: 1, pages, jobs: [job] } as const;
  assert.ok(nothingNew(ended));
  assert.ok(!nothingNew({ ...ended, jobs: [{ ...job, fresh: true }] }));
  assert.ok(nothingNew({ ...ended, jobs: [{ ...job, fresh: true, no: true }] }));
  assert.ok(!nothingNew({ ...ended, againOf: null }));
  // None of its pages could be read, or one has more that was not.
  assert.ok(!nothingNew({ ...ended, pages: [page("1", { inLook: true, trouble: "noList" })] }));
  assert.ok(!nothingNew({ ...ended, pages: [page("1", { inLook: true, goesOn: "more" })] }));
});

void test("the pane's head leaves the page of the list to its own row", () => {
  assert.ok(rowsHavePage(shows(page("2"), page("1", { last: true }))));
  // The page has a row, and the list was not read from it last.
  assert.ok(!rowsHavePage(shows(page("1"))));
  assert.ok(!rowsHavePage(shows()));
});

void test("a search that ended with no new page has something to say, and one at work has not", () => {
  assert.ok(searchEnded({ searched: true, stage: "failed" }));
  assert.ok(searchEnded({ searched: true, stage: "stopped" }));
  for (const stage of ["done", "searching"] as const)
    assert.ok(!searchEnded({ searched: true, stage }), stage);
  assert.ok(!searchEnded({ searched: false, stage: "failed" }));
});
