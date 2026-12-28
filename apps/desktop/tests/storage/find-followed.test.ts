// The new jobs of followed employers in the one list for them (ARCHITECTURE §6.6): what a press puts
// there, what the AI is told, and that a job has one standing there and on the employers' page. Real
// SQLite and the scripted harness. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import {
  followEmployer,
  type FoundJob,
  keepJobs,
  listEmployers,
} from "@applycalm/core/followed-employers";
import { addLook, beginRead, keepRead, listLooks, lookOf } from "@applycalm/core/job-looks";
import { agreeToSite } from "@applycalm/core/look-sites";
import { addEntry } from "@applycalm/core/profile";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { inParts, listTextOf } from "../../src/main/find-followed.ts";
import { followedJobs } from "../../src/main/followed-jobs.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import {
  CODEX,
  ENTRY,
  flowOn,
  type Given,
  HERE,
  judged,
  pageOf,
  started,
} from "./find-flow-setup.ts";

const KESTREL = {
  system: "lever",
  board: "kestrel-maps",
  name: "Kestrel Maps",
  words: "",
} as const;
const ORCHARD = {
  system: "greenhouse",
  board: "orchardlane",
  name: "Orchard Lane",
  words: "",
} as const;
const EDITOR: FoundJob = {
  job: "k-1",
  title: "Map Editor",
  place: "Berlin",
  words: "Pays EUR 60,000. You need German.",
};
const TESTER: FoundJob = { job: "k-2", title: "Map Tester", place: "Leeds" };
const PLANNER: FoundJob = { job: "4001", title: "Garden Planner", place: "York" };
const KESTREL_AT = "https://jobs.lever.co/kestrel-maps";

/** Follows both employers, whose lists held nothing before those jobs. */
async function followsBoth(workspace: Workspace) {
  const ids: string[] = [];
  for (const [employer, jobs] of [
    [KESTREL, [EDITOR, TESTER]],
    [ORCHARD, [PLANNER]],
  ] as const) {
    const id = await workspace(followEmployer(employer));
    await workspace(keepJobs(id, []));
    await workspace(keepJobs(id, jobs));
    ids.push(String(id));
  }
  return ids;
}
const { agreed: _site, ...PRESS } = HERE;
const asks = (employers: readonly string[], more: { readonly search?: string } = {}) => ({
  ...PRESS,
  agreed: null,
  ...more,
  followed: { employers, to: CODEX, name: "New jobs of employers you follow" },
});
const row = (link: number, title: string, more: object = {}) => ({
  link,
  title,
  company: "",
  place: "",
  pay: "",
  wishes: [{ holds: "unknown", quote: "" }],
  facts: [],
  ...more,
});
const lists = (jobs: readonly object[], questions: readonly string[] = []) => ({
  name: "ac_jobs_listed",
  arguments: { jobs, questions, total: null, unlinked: 0 },
});
const german = { label: "German", kind: "must", quote: "You need German" };

async function following(given: Given = {}) {
  const on = await flowOn(given);
  await on.workspace(addEntry(ENTRY));
  const employers = await followsBoth(on.workspace);
  const jobs = followedJobs(on.workspace);
  const shown = async () =>
    (await on.workspace(listEmployers)).flatMap((each) => each.jobs.map(({ title }) => title));
  const waits = async () => [...(await jobs.waiting()).values()].reduce((sum, n) => sum + n, 0);
  return { ...on, employers, jobs, shown, waits };
}

void test("a press compares the new jobs of the chosen employers in a list of their own", async () => {
  const told: string[] = [];
  const hears = (calls: Parameters<typeof fakeHarness>[0]) => () =>
    fakeHarness(calls, {}, (task) => {
      told.push(task);
      return Promise.resolve();
    });
  // The agent leaves out the second job, which the employer lists all the same.
  const editor = row(2, "Map Editor", { pay: "EUR 60,000", facts: [german] });
  const { flow, look, seen, employers, waits, workspace } = await following({
    turns: [hears([lists([editor], ["German"])]), hears([judged(2)])],
  });
  assert.equal(await waits(), 3);
  const search = started(await flow.here(asks(employers.slice(0, 1))));
  const found = await look(search);
  assert.deepEqual(
    [found.name, found.follows, found.stage, found.problem, found.found, found.pageUrl],
    ["New jobs of employers you follow", true, "done", null, 2, null],
  );
  assert.deepEqual(
    found.jobs.map(({ address, title, company, pay, verdict }) => [
      address,
      title,
      company,
      pay,
      verdict,
    ]),
    [
      [`${KESTREL_AT}/k-2`, "Map Tester", "Kestrel Maps", "", "look"],
      [`${KESTREL_AT}/k-1`, "Map Editor", "Kestrel Maps", "EUR 60,000", "look"],
    ],
  );
  assert.deepEqual(found.jobs[1]?.facts, [german]);
  assert.deepEqual(found.filters, [{ label: "German", keep: "ask" }]);
  const [reading = "", judging = ""] = told;
  assert.match(reading, /You need German/);
  assert.doesNotMatch(reading, /Rana|QGIS|Garden Planner/);
  assert.match(judging, /You need German/);
  assert.match(judging, /QGIS/);
  assert.doesNotMatch(judging, /Rana|rana@|https:/);
  // No page opened, and the job of the other employer waits.
  assert.deepEqual([seen.opened, seen.reads, seen.failures], [[], 0, []]);
  assert.equal(await waits(), 1);
  assert.equal((await workspace(listLooks)).length, 1);
});

void test("the next press takes only what is new since, into the same list", async () => {
  const { flow, look, employers, waits } = await following({
    turns: [
      () => fakeHarness([lists([row(1, "Map Tester")])]),
      () => fakeHarness([judged(2)]),
      () => fakeHarness([lists([row(1, "Garden Planner")])]),
      () => fakeHarness([judged(1)]),
    ],
  });
  const search = started(await flow.here(asks(employers.slice(0, 1))));
  await look(search);
  assert.equal(started(await flow.here(asks(employers))), search);
  const { jobs, found } = await look(search);
  assert.equal(found, 1);
  assert.deepEqual(
    jobs.map(({ title }) => title),
    ["Map Tester", "Map Editor", "Garden Planner"],
  );
  assert.equal(await waits(), 0);
  assert.deepEqual(await flow.here(asks(employers)), { kind: "refused", why: "nothingNew" });
});

void test("another AI than the page named gets nothing, and no list is made", async () => {
  const { flow, seen, workspace, employers } = await following();
  const ask = asks(employers);
  const other = { ...ask.followed, to: { ...CODEX, model: "gpt-9" } };
  assert.deepEqual(await flow.here({ ...ask, followed: other }), {
    kind: "refused",
    why: "agentChanged",
  });
  assert.equal(seen.turns, 0);
  assert.deepEqual(await workspace(listLooks), []);
});

void test("the jobs stay in the list when the AI reaches its limit, and can be compared later", async () => {
  const limit = new CodexTurnFailed({
    message: "",
    limit: { resetsAt: "2026-12-29T18:00:00.000Z" },
  });
  const { flow, look, employers } = await following({
    turns: [() => fakeHarness([], { fails: limit }), () => fakeHarness([judged(3)])],
  });
  const search = started(await flow.here(asks(employers)));
  const cut = await look(search);
  assert.deepEqual([cut.stage, cut.problem, cut.jobs.length], ["failed", "usageLimit", 3]);
  await flow.judge(String(search));
  const done = await look(search);
  assert.equal(done.stage, "done");
  assert.ok(done.jobs.every(({ verdict }) => verdict === "look"));
});

void test("a no in the list takes the job off the employers' page, and an undo brings it back", async () => {
  const { flow, look, workspace, employers, jobs, shown } = await following({
    turns: [() => fakeHarness([lists([row(1, "Garden Planner")])]), () => fakeHarness([judged(3)])],
  });
  const search = started(await flow.here(asks(employers)));
  const { jobs: rows } = await look(search);
  const planner = rows.find(({ title }) => title === "Garden Planner")?.id;
  const editor = rows.find(({ title }) => title === "Map Editor");
  assert.ok(planner !== undefined && editor !== undefined);
  // Another search met the same job on another address of its page.
  const other = await workspace(addLook("Maps", []));
  const page = { address: "https://jobs.example.com/list", title: "Jobs", profile: "work" };
  await workspace(beginRead(other, page));
  const met = {
    address: "https://jobs.lever.co/Kestrel-Maps/k-1/apply",
    title: editor.title,
    company: "",
    place: "",
    pay: "",
    words: "Map Editor",
    wishes: {},
    facts: [],
  };
  const read = { questions: [], total: null, unlinked: 0, onPage: 1, leftOnPage: 0 };
  await workspace(keepRead(other, { ...read, jobs: [met] }));
  const refused = async (id: number) =>
    (await workspace(lookOf(id))).jobs.flatMap(({ title, no }) => (no ? [title] : []));

  await jobs.saysNo(search, planner, true);
  await jobs.saysNo(search, editor.id, true);
  assert.deepEqual(await shown(), ["Map Tester"]);
  assert.deepEqual(await refused(other), ["Map Editor"]);
  await jobs.saysNo(search, planner, false);
  assert.deepEqual((await shown()).toSorted(), ["Garden Planner", "Map Tester"]);

  const tester = (await workspace(listEmployers))
    .flatMap((employer) => employer.jobs)
    .find(({ title }) => title === "Map Tester");
  assert.ok(tester !== undefined);
  await jobs.dismisses(tester.id);
  assert.deepEqual((await refused(search)).toSorted(), ["Map Editor", "Map Tester"]);
});

void test("a job with an application is started in the list and on the employers' page", async () => {
  const { flow, look, workspace, employers, shown } = await following({
    turns: [() => fakeHarness([lists([row(1, "Garden Planner")])]), () => fakeHarness([judged(3)])],
  });
  // They applied on a job site, whose address is another one.
  const applied = await workspace(
    addApplication({
      company: "Orchard Lane Ltd",
      roleTitle: "Garden Planner",
      location: "York, UK",
      sourceUrl: "https://board.example.com/77",
      status: "applied",
    }),
  );
  const { jobs } = await look(started(await flow.here(asks(employers))));
  const planner = jobs.find(({ title }) => title === "Garden Planner");
  assert.deepEqual([planner?.application, planner?.came], [applied, "applied"]);
  assert.deepEqual((await shown()).toSorted(), ["Map Editor", "Map Tester"]);
});

void test("a look again at a page of that list compares the new jobs of employers with the page's", async () => {
  const at = "https://jobs.example.com/maps";
  const { flow, look, workspace, employers } = await following({
    turns: [
      () => fakeHarness([lists([row(1, "Garden Planner")])]),
      () => fakeHarness([judged(1)]),
      () => fakeHarness([lists([row(1, "Editor 1")])]),
      () => fakeHarness([judged(1)]),
      // The page shows nothing new. The other employer's jobs come after it.
      () => fakeHarness([lists([])]),
      () => fakeHarness([lists([row(1, "Map Tester")])]),
      () => fakeHarness([judged(2)]),
    ],
    page: {
      address: at,
      read: (had) => Promise.resolve(pageOf([1], { address: at, had })),
    },
    follows: true,
  });
  await workspace(agreeToSite("jobs.example.com"));
  const search = started(await flow.here(asks(employers.slice(1))));
  assert.equal((await look(search)).found, 1);
  assert.equal(started(await flow.here({ ...HERE, search: String(search) })), search);
  await look(search);
  const again = { ...asks(employers, { search: String(search) }), again: true };
  const answer = await flow.here(again);
  assert.deepEqual(answer, { kind: "looking", search: String(search) });
  const { jobs, found, againOf, stage } = await look(search);
  assert.ok(jobs.every(({ verdict }) => verdict === "look"));
  assert.deepEqual([found, againOf, stage], [2, 1, "done"]);
  assert.deepEqual(jobs.map(({ title }) => title).toSorted(), [
    "Editor 1",
    "Garden Planner",
    "Map Editor",
    "Map Tester",
  ]);
});

void test("each job's employer can be followed where its address is one of a public list", async () => {
  const { jobs } = await following();
  const standing = await jobs.standing();
  assert.equal(standing(["https://board.example.com/77", `${KESTREL_AT}/k-1`]), "followed");
  assert.equal(standing(["https://jobs.ashbyhq.com/millpond/8c1d-1"]), "open");
  assert.equal(standing(["https://board.example.com/77"]), "none");
});

const job = (address: string, words: string) => ({
  address,
  title: words,
  company: "",
  place: "",
  pay: "",
  words,
  wishes: {},
  facts: [],
});

void test("the jobs of a long press are read in parts, each with numbers of its own", () => {
  const jobs = ["a", "b", "c"].map((name) => job(`https://${name}.example.com/`, name.repeat(40)));
  const parts = inParts(jobs, 130);
  assert.deepEqual(
    parts.map((part) => part.length),
    [2, 1],
  );
  const text = listTextOf(parts[1] ?? []);
  assert.equal(text.text, `- [1] ${"c".repeat(40)}`);
  assert.equal(text.address(1), "https://c.example.com/");
  assert.equal(text.address(2), undefined);
  assert.deepEqual([...text.wordsOf([1, 2])], [[1, "c".repeat(40)]]);
  // One longer than a turn takes stands in a part of its own.
  assert.equal(inParts(jobs, 10).length, 3);
});
