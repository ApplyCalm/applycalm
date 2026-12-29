// What the page of found jobs draws from a look (ARCHITECTURE §6.6). Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FoundJob, Look } from "../../../src/shared/find-jobs.ts";
import {
  answersTo,
  foundList,
  namesPay,
  newIn,
  newLeftOut,
  stillTicked,
  ticked,
  ticksIn,
  whysOf,
} from "../../../src/renderer/find/found-list.ts";

const PAY = "From €70,000 a year";
const german = { label: "German", kind: "must" as const, quote: "Deutsch C1" };
const plus = { ...german, kind: "plus" as const };

const job = (id: string, given: Partial<FoundJob> = {}): FoundJob => ({
  id,
  title: `Engineer ${id}`,
  company: "Kestrel Maps",
  place: "Berlin",
  pay: "",
  wishes: { [PAY]: "yes" },
  facts: [],
  verdict: "good",
  fits: null,
  gap: null,
  cv: null,
  application: null,
  came: null,
  no: false,
  fresh: false,
  sites: [{ place: null, site: "jobs.example.com" }],
  employer: "none",
  ...given,
});
const look = (jobs: readonly FoundJob[], given: Partial<Look> = {}): Look => ({
  id: "4",
  name: "Maps",
  wishes: [{ text: PAY, on: true }],
  filters: [],
  stage: "done",
  problem: null,
  resetsAt: null,
  provider: null,
  page: "https://jobs.example.com/jobs",
  site: "jobs.example.com",
  elsewhere: false,
  lookedAt: "2026-12-03T14:00:00.000Z",
  endedAt: "2026-12-03T14:02:00.000Z",
  total: null,
  unlinked: 0,
  onPage: 0,
  leftOnPage: 0,
  found: 0,
  pagesRead: 1,
  goesOn: null,
  searched: false,
  againAt: null,
  againOf: null,
  otherWords: false,
  follows: false,
  pages: [],
  jobs,
  ...given,
});
const ids = (rows: readonly { readonly job: FoundJob }[]) => rows.map((row) => row.job.id);

void test("the jobs stand in groups, each in the order of the page", () => {
  const list = foundList(
    look([
      job("1", { wishes: { [PAY]: "unknown" } }),
      job("2"),
      job("3", { wishes: { [PAY]: "no" } }),
      job("4", { verdict: null }),
      job("5"),
    ]),
  );
  assert.deepEqual(
    [ids(list.good), ids(list.look), ids(list.open), ids(list.out)],
    [["2", "5"], ["1"], ["4"], ["3"]],
  );
  assert.deepEqual(list.look[0]?.missing, [PAY]);
  assert.deepEqual(list.out[0]?.because, { wish: PAY });
  assert.equal(list.unjudged, 1);
});

void test("Left out says why, with how many jobs each reason holds for", () => {
  const jobs = [
    job("1", { facts: [german] }),
    job("2", { verdict: "out" }),
    job("3", { facts: [german] }),
    job("4", { facts: [plus] }),
    job("5", { wishes: { [PAY]: "no" } }),
    job("6"),
  ];
  const { out } = foundList(look(jobs, { filters: [{ label: "German", keep: "out" }] }));
  assert.deepEqual(whysOf(out), [
    { kind: "requires", what: "German", count: 2 },
    { kind: "unfit", what: "", count: 1 },
    { kind: "mentions", what: "German", count: 1 },
    { kind: "against", what: PAY, count: 1 },
  ]);
  const only = foundList(look(jobs.slice(5), { filters: [{ label: "German", keep: "only" }] }));
  assert.deepEqual(whysOf(only.out), [{ kind: "silent", what: "German", count: 1 }]);
});

void test("a posting silent on a pay the person wants says so once", () => {
  assert.ok(namesPay(["Berlin", "From €70,000 a year"]));
  assert.ok(namesPay(["٤٠٬٠٠٠ جنيه"]));
  assert.ok(!namesPay(["Berlin", "4 days a week"]));
});

void test("each wish and answer in use is a chip, and what is off is offered again", () => {
  const jobs = [job("1", { facts: [german] }), job("2", { facts: [plus] }), job("3")];
  const using = foundList(look(jobs, { filters: [{ label: "German", keep: "out" }] }));
  assert.deepEqual(using.chips, [{ wish: PAY }, { label: "German", keep: "out" }]);
  assert.deepEqual(using.offers, []);

  const off = foundList(
    look(jobs, {
      wishes: [{ text: PAY, on: false }],
      filters: [{ label: "German", keep: "show" }],
    }),
  );
  assert.deepEqual(off.chips, []);
  assert.deepEqual(off.offers, [
    { wish: PAY },
    { label: "German", keep: "out", count: 2 },
    { label: "German", keep: "plus", count: 1 },
    { label: "German", keep: "only", count: 2 },
  ]);
});

void test("only a fact some jobs demand and some welcome offers to keep the ones that welcome it", () => {
  const { offers } = foundList(look([job("1", { facts: [german] }), job("2")]));
  assert.deepEqual(offers, [
    { label: "German", keep: "out", count: 1 },
    { label: "German", keep: "only", count: 1 },
  ]);
});

void test("a question waits until its page was read, and then stands alone", () => {
  const jobs = [job("1", { facts: [german] }), job("2")];
  const filters = [{ label: "German", keep: "ask" as const }];
  assert.equal(foundList(look(jobs, { filters })).question?.label, "German");
  assert.equal(foundList(look(jobs, { filters, stage: "reading" })).question, undefined);
  assert.equal(foundList(look(jobs, { filters, stage: "judging" })).question?.label, "German");
});

/** What each answer to the question about German leaves out, which the list then does. */
const answered = (jobs: readonly FoundJob[]) => {
  const asked = foundList(look(jobs, { filters: [{ label: "German", keep: "ask" }] })).question;
  const answers = asked === undefined ? [] : answersTo(asked);
  for (const { keep, out } of answers) {
    const then = foundList(look(jobs, { filters: [{ label: "German", keep }] }));
    assert.equal(then.out.length, out, keep);
  }
  return answers.map(({ keep, out }) => [keep, out]);
};

void test("each answer to the question leaves out as many jobs as it says", () => {
  const [first, second] = [job("1", { facts: [german] }), job("2", { facts: [german] })];
  const welcomes = job("3", { facts: [plus] });
  assert.deepEqual(answered([first, second, welcomes, job("4")]), [
    ["plus", 2],
    ["out", 3],
    ["show", 0],
  ]);
  assert.deepEqual(answered([first, second, job("4")]), [
    ["out", 2],
    ["show", 0],
  ]);
  assert.deepEqual(answered([welcomes, job("4")]), [
    ["out", 1],
    ["show", 0],
  ]);
});

void test("a tick is the person's, at most ten, and never on a job applied to already", () => {
  const jobs = Array.from({ length: 12 }, (_, at) => job(String(at + 1)));
  let chosen: readonly string[] = [];
  for (const { id } of jobs) chosen = ticked(chosen, id, jobs);
  assert.deepEqual(chosen, ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  assert.equal(ticked(chosen, "3", jobs).includes("3"), false);
  const taken = [job("1", { application: "9" }), job("2")];
  assert.deepEqual(ticked([], "1", taken), []);
  // One that got an application of its own since is no longer chosen.
  assert.deepEqual(ticked(["1"], "2", taken), ["2"]);
});

void test("a job an answer leaves out loses its tick, and one ticked there keeps it", () => {
  const jobs = [job("1", { facts: [german] }), job("2"), job("3", { verdict: "out" })];
  const ticks = [
    { id: "1", leftOut: false },
    { id: "2", leftOut: false },
    { id: "3", leftOut: true },
  ];
  assert.deepEqual(stillTicked(ticks, foundList(look(jobs))), ticks);
  const without = foundList(look(jobs, { filters: [{ label: "German", keep: "out" }] }));
  assert.deepEqual(
    stillTicked(ticks, without).map(({ id }) => id),
    ["2", "3"],
  );
});

void test("a tick that went stays away when its job comes back, and counts until the next tick", () => {
  const jobs = [job("1", { facts: [german] }), job("2")];
  const all = foundList(look(jobs));
  const without = foundList(look(jobs, { filters: [{ label: "German", keep: "out" }] }));
  const first = { ticks: ["1", "2"].map((id) => ({ id, leftOut: false })), gone: 0 };
  assert.equal(ticksIn(first, all), first);
  const cut = ticksIn(first, without);
  assert.deepEqual([cut.ticks.map(({ id }) => id), cut.gone], [["2"], 1]);
  assert.equal(ticksIn(cut, all), cut);
});

void test("a no covers a tick, and its Undo brings the tick back", () => {
  const first = { ticks: [{ id: "1", leftOut: false }], gone: 0 };
  assert.equal(ticksIn(first, foundList(look([job("1", { no: true }), job("2")]))), first);
  // A filter that leaves it out as well takes it once the no is gone.
  const filters = [{ label: "German", keep: "out" as const }];
  const without = foundList(look([job("1", { facts: [german] }), job("2")], { filters }));
  assert.deepEqual(ticksIn(first, without), { ticks: [], gone: 1 });
});

void test("a job the person said no to is left out first of all, and is neither ticked nor compared", () => {
  const refused = job("1", { no: true, verdict: null });
  const list = foundList(look([refused, job("2", { wishes: { [PAY]: "no" } }), job("3")]));
  assert.deepEqual(
    list.out.map(({ job: { id }, because }) => [id, because]),
    [
      ["1", "saidNo"],
      ["2", { wish: PAY }],
    ],
  );
  assert.equal(list.unjudged, 0);
  assert.deepEqual(
    whysOf(list.out).map(({ kind }) => kind),
    ["saidNo", "against"],
  );
  assert.deepEqual(ticked([], "1", [refused]), []);
});

void test("the new jobs of a group come first", () => {
  const list = foundList(
    look([job("1"), job("2", { fresh: true }), job("3"), job("4", { fresh: true })]),
  );
  assert.deepEqual(
    list.good.map(({ job: { id } }) => id),
    ["2", "4", "1", "3"],
  );
});

void test("new jobs are counted, and marked while others stand beside them", () => {
  const [old, fresh] = [job("1"), job("2", { fresh: true })];
  assert.deepEqual(newIn(look([old, fresh])), { count: 1, marked: true });
  assert.deepEqual(newIn(look([fresh])), { count: 1, marked: false });
  const refused = job("3", { fresh: true, no: true });
  const unfit = job("4", { fresh: true, verdict: "out" });
  assert.equal(newIn(look([old, fresh, refused, unfit])).count, 2);
  assert.equal(newLeftOut(foundList(look([old, fresh, refused, unfit]))), 1);
});
