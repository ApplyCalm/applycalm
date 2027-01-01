// How a list of found jobs falls into its groups, and which question the page asks (ARCHITECTURE
// §6.6). Every answer comes from saved facts, so none of this needs the AI. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { factsOf, type Filter, groupOf, questionOf, type SortedJob } from "../src/job-groups.ts";

const REMOTE = "Berlin or remote";
const PAY = "From €70,000 a year";
const WISHES = [
  { text: REMOTE, on: true },
  { text: PAY, on: true },
];
const german = (kind: "must" | "plus") => ({ label: "German", kind, quote: "Deutsch C1" });
const AGENCY = { label: "Agency", kind: "is" as const, quote: "for our client" };

const job = (given: Partial<SortedJob> = {}): SortedJob => ({
  wishes: { [REMOTE]: "yes", [PAY]: "yes" },
  facts: [],
  verdict: "good",
  no: false,
  ...given,
});
const filter = (keep: Filter["keep"], label = "German"): Filter => ({ label, keep });

void test("a job that has every wish and was judged a fit is a good fit", () => {
  assert.deepEqual(groupOf(job(), WISHES, []), { group: "good" });
});

void test("a fact the posting does not state makes a job worth a look, and names what is missing", () => {
  const silent = job({ wishes: { [REMOTE]: "yes", [PAY]: "unknown" } });
  assert.deepEqual(groupOf(silent, WISHES, []), { group: "look", missing: [PAY] });
});

void test("the verdict alone decides on a wish added after the page was read", () => {
  const added = [...WISHES, { text: "Four days a week", on: true }];
  assert.deepEqual(groupOf(job(), added, []), { group: "good" });
  assert.deepEqual(groupOf(job({ verdict: "look" }), added, []), { group: "look", missing: [] });
});

void test("a job nobody judged yet is worth a look, with nothing missing", () => {
  assert.deepEqual(groupOf(job({ verdict: null }), WISHES, []), { group: "look", missing: [] });
  assert.deepEqual(groupOf(job({ verdict: "look" }), WISHES, []), { group: "look", missing: [] });
});

void test("a job against a wish is left out for it, and comes back once the wish is off", () => {
  const far = job({ wishes: { [REMOTE]: "no", [PAY]: "yes" } });
  assert.deepEqual(groupOf(far, WISHES, []), { group: "out", because: { wish: REMOTE } });
  const without = WISHES.map((wish) => (wish.text === REMOTE ? { ...wish, on: false } : wish));
  assert.deepEqual(groupOf(far, without, []), { group: "good" });
});

void test("each filter leaves out the jobs it names and no other", () => {
  const demands = job({ facts: [german("must")] });
  const welcomes = job({ facts: [german("plus")] });
  const out = { group: "out", because: { label: "German", keep: "out" } };
  assert.deepEqual(groupOf(demands, WISHES, [filter("out")]), out);
  assert.deepEqual(groupOf(welcomes, WISHES, [filter("out")]), out);
  assert.deepEqual(groupOf(job(), WISHES, [filter("out")]), { group: "good" });

  assert.deepEqual(groupOf(demands, WISHES, [filter("plus")]), {
    group: "out",
    because: { label: "German", keep: "plus" },
  });
  assert.deepEqual(groupOf(welcomes, WISHES, [filter("plus")]), { group: "good" });

  assert.deepEqual(groupOf(job(), WISHES, [filter("only")]), {
    group: "out",
    because: { label: "German", keep: "only" },
  });
  assert.deepEqual(groupOf(demands, WISHES, [filter("only")]), { group: "good" });
});

void test("a question still open and one answered with Show them leave nothing out", () => {
  const demands = job({ facts: [german("must")] });
  assert.deepEqual(groupOf(demands, WISHES, [filter("ask")]), { group: "good" });
  assert.deepEqual(groupOf(demands, WISHES, [filter("show")]), { group: "good" });
});

void test("a job judged as no fit is left out, unless a filter already says why", () => {
  const unfit = job({ verdict: "out", facts: [AGENCY] });
  assert.deepEqual(groupOf(unfit, WISHES, []), { group: "out", because: "judged" });
  assert.deepEqual(groupOf(unfit, WISHES, [filter("out", "Agency")]), {
    group: "out",
    because: { label: "Agency", keep: "out" },
  });
});

void test("the facts of a list are counted, the most common first", () => {
  const jobs = [
    job({ facts: [AGENCY, german("must"), german("must")] }),
    job({ facts: [german("plus")] }),
    job({ facts: [german("must")] }),
  ];
  assert.deepEqual(factsOf(jobs), [
    { label: "German", count: 3, must: 2, plus: 1 },
    { label: "Agency", count: 1, must: 0, plus: 0 },
  ]);
});

void test("the page asks one question at a time, and only one whose answer changes the list", () => {
  const jobs = [job({ facts: [german("must"), AGENCY] }), job({ facts: [AGENCY] }), job()];
  const asked = [filter("ask"), filter("ask", "Agency")];
  assert.equal(questionOf(jobs, WISHES, asked)?.label, "German");
  assert.equal(questionOf(jobs, WISHES, [filter("out"), filter("ask", "Agency")])?.label, "Agency");
  assert.equal(questionOf(jobs, WISHES, [filter("show"), filter("out", "Agency")]), undefined);
  // Every job says it, or none does, so there is nothing to choose between.
  const all = [job({ facts: [AGENCY] }), job({ facts: [AGENCY] })];
  assert.equal(questionOf(all, WISHES, [filter("ask", "Agency"), filter("ask")]), undefined);
});

void test("a question counts only the jobs still in the list", () => {
  const far = job({ facts: [german("must")], wishes: { [REMOTE]: "no", [PAY]: "yes" } });
  const near = job({ facts: [german("must")] });
  assert.deepEqual(questionOf([far, near, job()], WISHES, [filter("ask")]), {
    label: "German",
    count: 1,
    must: 1,
    plus: 0,
  });
  assert.equal(questionOf([far, job()], WISHES, [filter("ask")]), undefined);
});

void test("a job the person said no to is left out for that, whatever else holds of it", () => {
  const refused = job({ no: true, wishes: { [REMOTE]: "no" }, verdict: "out" });
  assert.deepEqual(groupOf(refused, WISHES, []), { group: "out", because: "saidNo" });
});
