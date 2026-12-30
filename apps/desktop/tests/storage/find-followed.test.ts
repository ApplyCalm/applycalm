// The new jobs of followed employers in the one list for them (ARCHITECTURE §6.6): what a press puts
// there, what the AI is told, and that a job has one standing there and on the employers' page. Real
// SQLite and the scripted harness. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepOffSites } from "@applycalm/browser-engine/guard/managed";
import { addApplication } from "@applycalm/core/applications";
import { dismissJob, listEmployers } from "@applycalm/core/followed-employers";
import {
  addLook,
  beginRead,
  endLook,
  keepRead,
  listLooks,
  lookOf,
} from "@applycalm/core/job-looks";
import { sayNo } from "@applycalm/core/job-standing";
import { renameSearch } from "@applycalm/core/searches";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { inParts, listTextOf } from "../../src/main/find-followed.ts";
import { CODEX, judged, started } from "./find-flow-setup.ts";
import { asks, following, german, KESTREL_AT, lists, row } from "./find-followed-setup.ts";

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
  const { flow, look, workspace, employers, shown } = await following({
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

  await workspace(sayNo(search, planner, true));
  await workspace(sayNo(search, editor.id, true));
  assert.deepEqual(await shown(), ["Map Tester"]);
  assert.deepEqual(await refused(other), ["Map Editor"]);
  await workspace(sayNo(search, planner, false));
  assert.deepEqual((await shown()).toSorted(), ["Garden Planner", "Map Tester"]);

  const tester = (await workspace(listEmployers))
    .flatMap((employer) => employer.jobs)
    .find(({ title }) => title === "Map Tester");
  assert.ok(tester !== undefined);
  await workspace(dismissJob(tester.id));
  assert.deepEqual((await refused(search)).toSorted(), ["Map Editor", "Map Tester"]);
});

void test("a job with an application is started in the list and on the employers' page", async () => {
  const told: string[] = [];
  const { flow, look, workspace, employers, shown } = await following({
    turns: [
      () =>
        fakeHarness([lists([row(1, "Map Tester")])], {}, async (task) => {
          told.push(task);
        }),
      () => fakeHarness([judged(3)]),
    ],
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
  // What it says is not read any more.
  assert.match(told[0] ?? "", /Map Tester/);
  assert.doesNotMatch(told[0] ?? "", /Garden Planner/);
});

void test("a press compares what its dialog named, and leaves what an earlier one left to the list", async () => {
  const limit = new CodexTurnFailed({ message: "", limit: {} });
  const told: string[] = [];
  const hears = (call: Parameters<typeof fakeHarness>[0][number]) => () =>
    fakeHarness([call], {}, async (task) => {
      told.push(task);
    });
  const { flow, look, employers } = await following({
    turns: [
      () => fakeHarness([], { fails: limit }),
      hears(lists([row(1, "Garden Planner")])),
      hears(judged(1)),
      hears(judged(2)),
    ],
  });
  const search = started(await flow.here(asks(employers.slice(0, 1))));
  assert.equal((await look(search)).stage, "failed");
  await flow.here(asks(employers.slice(1)));
  const { jobs, stage } = await look(search);
  assert.deepEqual(
    [stage, jobs.map(({ title, verdict }) => [title, verdict])],
    [
      "done",
      [
        ["Map Tester", null],
        ["Map Editor", null],
        ["Garden Planner", "look"],
      ],
    ],
  );
  assert.ok(told.length === 2 && told.every((task) => !/Map (?:Tester|Editor)/u.test(task)));
  // The list's own press compares those.
  await flow.judge(String(search));
  assert.ok((await look(search)).jobs.every(({ verdict }) => verdict === "look"));
});

void test("the AI is told neither the list's own name nor a job that joined a row", async () => {
  const told: string[] = [];
  const hears = (call: Parameters<typeof fakeHarness>[0][number]) => () =>
    fakeHarness([call], {}, (task) => {
      told.push(task);
      return Promise.resolve();
    });
  const { flow, look, workspace, employers, waits, shown } = await following({
    turns: [
      hears(lists([row(1, "Garden Planner")])),
      hears(judged(1)),
      hears(lists([row(1, "Map Tester")])),
      hears(judged(1, 3)),
    ],
  });
  const search = started(await flow.here(asks(employers.slice(1))));
  await look(search);
  await workspace(renameSearch(search, "Away from my boss at Lumen"));
  // A job site has the editor's job too, and they said no to it there.
  const page = { address: "https://gardens.example.com/jobs", title: "Jobs", profile: "work" };
  await workspace(beginRead(search, page));
  const met = {
    address: "https://gardens.example.com/77",
    title: "Map Editor",
    company: "Kestrel Maps",
    place: "Berlin",
    pay: "EUR 60,000",
    words: "Map Editor",
    wishes: {},
    facts: [],
  };
  const read = { questions: [], total: null, unlinked: 0, onPage: 1, leftOnPage: 0 };
  await workspace(keepRead(search, { ...read, jobs: [met] }));
  await workspace(endLook(search, { stage: "done" }));
  await workspace(sayNo(search, 2, true));
  told.length = 0;
  started(await flow.here(asks(employers.slice(0, 1))));
  const { found, jobs } = await look(search);
  assert.deepEqual([found, jobs.length], [1, 3]);
  assert.ok(told.length === 2 && told.every((task) => task.includes("Map Tester")));
  assert.ok(told.every((task) => !/at Lumen|my boss|Map Editor/u.test(task)));
  // That employer's own page follows the no.
  assert.deepEqual(
    [await waits(), (await shown()).toSorted()],
    [0, ["Garden Planner", "Map Tester"]],
  );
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

void test("no job on a site an organisation keeps the agent off goes to the AI or waits for it", async (t) => {
  t.after(() => keepOffSites([]));
  const { jobs, employers, shown, waits } = await following();
  keepOffSites(["lever.co"]);
  assert.deepEqual(
    (await jobs.toCompare(employers.map(Number))).map(({ title }) => title),
    ["Garden Planner"],
  );
  assert.equal(await waits(), 1);
  // Greenhouse shows a job on two hosts, and the file may name either.
  keepOffSites(["job-boards.greenhouse.io"]);
  assert.deepEqual(
    (await jobs.toCompare(employers.map(Number))).map(({ title }) => title),
    ["Map Tester", "Map Editor"],
  );
  // The person sees them on the employers' page all the same.
  assert.equal((await shown()).length, 3);
});
