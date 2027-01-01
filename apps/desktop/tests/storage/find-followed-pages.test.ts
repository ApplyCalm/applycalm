// A look again at the list of followed employers' jobs that pages were read into as well (ARCHITECTURE
// §6.6): one press compares the jobs of employers once, whatever comes of the pages. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addLook, lookOf } from "@applycalm/core/job-looks";
import { seeList } from "@applycalm/core/look-again";
import { agreeToSite, forgetSite } from "@applycalm/core/look-sites";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { PageRead } from "../../src/main/find-page.ts";
import { turn } from "./find-again-setup.ts";
import { CODEX, type Given, HERE, judged, pageOf, started } from "./find-flow-setup.ts";
import { asks, following, german, KESTREL_AT, lists, row } from "./find-followed-setup.ts";

const MAPS_AT = "https://jobs.example.com/maps";

/**
 * The followed list with the job of one employer, and a page read into it that shows a job. The two of
 * the other employer wait. `turns` are those after that.
 */
async function withPage(turns: Given["turns"] = [], given: Given = {}) {
  const page: { reads: (had: ReadonlySet<string>) => PageRead } = {
    reads: (had) => pageOf([1], { address: MAPS_AT, had }),
  };
  const on = await following({
    turns: [
      turn(lists([row(1, "Garden Planner")])),
      turn(judged(1)),
      turn(lists([row(1, "Editor 1")])),
      turn(judged(1)),
      ...turns,
    ],
    follows: true,
    ...given,
    page: { address: MAPS_AT, read: (had) => Promise.resolve(page.reads(had)), ...given.page },
  });
  const { flow, look, workspace, employers, seen } = on;
  await workspace(agreeToSite("jobs.example.com"));
  const search = started(await flow.here(asks(employers.slice(1))));
  assert.equal((await look(search)).found, 1);
  assert.equal(started(await flow.here({ ...HERE, search: String(search) })), search);
  await look(search);
  const before = { turns: seen.turns, opened: seen.opened.length };
  const again = { ...asks(employers, { search: String(search) }), again: true };
  return { ...on, page, search, again, turnsSince: () => seen.turns - before.turns };
}
const titlesOf = (jobs: readonly { readonly title: string }[]) =>
  jobs.map(({ title }) => title).toSorted();
const ALL = ["Editor 1", "Garden Planner", "Map Editor", "Map Tester"];
const TESTER_READ = turn(lists([row(1, "Map Tester")]));

void test("a look again at a page of that list compares the new jobs of employers with the page's", async () => {
  // The page shows nothing new. The other employer's jobs come after it.
  const { flow, look, search, again, seen } = await withPage([
    turn(lists([])),
    TESTER_READ,
    turn(judged(2)),
  ]);
  const { joined } = seen;
  assert.deepEqual(await flow.here(again), { kind: "looking", search: String(search) });
  const { jobs, found, againOf, stage, goesOn, problem } = await look(search);
  assert.ok(jobs.every(({ verdict }) => verdict === "look"));
  assert.deepEqual([found, againOf, stage, problem], [2, 1, "done", null]);
  // The page hears as they join, as they wait no more.
  assert.equal(seen.joined, joined + 1);
  // They are no jobs from before for that page, which still stops at the one it had.
  assert.equal(goesOn, "seen");
  assert.deepEqual(titlesOf(jobs), ALL);
});

void test("the jobs of employers are compared once, also where no page of the list can be read", async () => {
  const { flow, look, search, again, page, turnsSince, waits } = await withPage([
    TESTER_READ,
    turn(judged(2)),
  ]);
  page.reads = () => ({ refused: "unreadable" });
  assert.deepEqual(await flow.here(again), { kind: "looking", search: String(search) });
  const { jobs, found, stage, problem, pages } = await look(search);
  assert.deepEqual([found, stage, problem, turnsSince()], [2, "done", null, 2]);
  assert.ok(jobs.every(({ verdict }) => verdict === "look"));
  assert.deepEqual(
    pages.map(({ trouble, inLook }) => [trouble, inLook]),
    [["unreadable", true]],
  );
  assert.equal(await waits(), 0);
});

void test("only the jobs that joined are new where no page could be read", async () => {
  const { flow, look, workspace, search, again, page } = await withPage([
    TESTER_READ,
    turn(judged(2)),
  ]);
  const { endedAt } = await look(search);
  await workspace(seeList(search, endedAt ?? ""));
  page.reads = () => ({ refused: "unreadable" });
  await flow.here(again);
  const { jobs } = await look(search);
  assert.deepEqual(titlesOf(jobs.filter(({ fresh }) => fresh)), ["Map Editor", "Map Tester"]);
});

void test("what a page said of a job that also waits from its employer stays, and is read once", async () => {
  const told: string[] = [];
  const hears = (call: Parameters<typeof fakeHarness>[0][number]) => () =>
    fakeHarness([call], {}, (task) => {
      told.push(task);
      return Promise.resolve();
    });
  const of = { pay: "EUR 65,000", facts: [german] };
  const { flow, look, search, again, page, waits } = await withPage([
    hears(lists([row(1, "Editor 7", of)])),
    hears(lists([row(1, "Map Tester")])),
    hears(judged(2)),
  ]);
  // The page lists the editor's job by its own address on the employer's system.
  page.reads = (had) =>
    pageOf([7, 1], {
      address: MAPS_AT,
      had,
      at: (job) =>
        job === 7 ? `${KESTREL_AT}/k-1` : `https://jobs.example.com/job/${String(job)}`,
      about: "EUR 65,000, You need German",
    });
  await flow.here(again);
  const { jobs, found, stage } = await look(search);
  const editor = jobs.find(({ address }) => address === `${KESTREL_AT}/k-1`);
  assert.deepEqual(
    [editor?.title, editor?.pay, editor?.facts, editor?.verdict],
    ["Editor 7", "EUR 65,000", [german], "look"],
  );
  assert.deepEqual([found, stage, await waits()], [2, "done", 0]);
  const [, employers = ""] = told;
  assert.match(employers, /Map Tester/);
  assert.doesNotMatch(employers, /Map Editor/);
});

void test("the jobs wait while a site's card does, and its yes compares the same ones once", async () => {
  const { flow, look, workspace, search, again, turnsSince, waits } = await withPage([
    turn(lists([])),
    TESTER_READ,
    turn(judged(2)),
  ]);
  await workspace(forgetSite("jobs.example.com"));
  const asked = await flow.here(again);
  assert.ok(asked.kind === "ask");
  assert.deepEqual([await waits(), turnsSince()], [2, 0]);
  assert.equal((await workspace(lookOf(search))).jobs.length, 2);
  const agreed = { site: "jobs.example.com", to: CODEX };
  await flow.here({ ...again, page: asked.page, agreed });
  const { jobs, found, problem } = await look(search);
  assert.deepEqual([found, problem, turnsSince(), await waits()], [2, null, 3, 0]);
  assert.deepEqual(titlesOf(jobs), ALL);
});

void test("a no to the card of the only page compares the jobs of employers all the same", async () => {
  const { flow, look, workspace, search, again, turnsSince } = await withPage([
    TESTER_READ,
    turn(judged(2)),
  ]);
  await workspace(forgetSite("jobs.example.com"));
  const asked = await flow.here(again);
  assert.ok(asked.kind === "ask" && asked.page !== null);
  started(await flow.here({ ...again, skip: [asked.page] }));
  const { found, stage } = await look(search);
  assert.deepEqual([found, stage, turnsSince()], [2, "done", 2]);
});

void test("the jobs of employers are compared though the person went on in the browser", async () => {
  // They used the page as it opened, or went to another one before it did.
  for (const [given, left] of [
    [{ used: "taken" }, "taken"],
    [{ opens: "away" }, "away"],
  ] as const) {
    const { flow, look, search, again } = await withPage([TESTER_READ, turn(judged(2))], given);
    started(await flow.here(again));
    const { found, goesOn, stage } = await look(search);
    assert.deepEqual([found, goesOn, stage], [2, left, "done"]);
  }
});

void test("a Stop while a page is read leaves the jobs of employers to the next press", async () => {
  const stops: (() => Promise<void>)[] = [];
  const { flow, look, search, again, seen, waits } = await withPage([
    () =>
      fakeHarness([lists([])], {}, async () => {
        stops.push(seen.stop ?? (() => Promise.resolve()));
        void seen.stop?.();
      }),
    turn(lists([])),
    TESTER_READ,
    turn(judged(2)),
  ]);
  await flow.here(again);
  const stopped = await look(search);
  assert.deepEqual([stops.length, stopped.stage, stopped.jobs.length], [1, "stopped", 2]);
  assert.equal(await waits(), 2);
  await flow.here(again);
  const { found, jobs } = await look(search);
  assert.deepEqual([found, titlesOf(jobs), await waits()], [2, ALL, 0]);
});

void test("a Stop right after the last page proved unreadable leaves the jobs of employers waiting", async () => {
  const on: { stops?: Promise<void> | undefined; armed: boolean } = { armed: false };
  const atChange: Given["atChange"] = (seen) => {
    if (!on.armed) return;
    on.armed = false;
    on.stops = seen.stop?.();
  };
  const { flow, look, search, again, page, turnsSince, waits } = await withPage(
    [TESTER_READ, turn(judged(2))],
    { atChange },
  );
  page.reads = () => ({ refused: "unreadable" });
  on.armed = true;
  await flow.here(again);
  await on.stops;
  const { jobs, stage } = await look(search);
  assert.deepEqual([stage, jobs.length, turnsSince(), await waits()], ["done", 2, 0, 2]);
});

void test("a look again compares no job that an earlier Stop left of an employer not chosen", async () => {
  const stops: (() => Promise<void>)[] = [];
  const { flow, look, search, again, seen, page, employers, turnsSince } = await withPage([
    () =>
      fakeHarness([lists([])], {}, async () => {
        stops.push(seen.stop ?? (() => Promise.resolve()));
        void seen.stop?.();
      }),
    turn(lists([row(1, "Editor 5")])),
    turn(judged(1)),
    turn(judged(2)),
  ]);
  page.reads = () => ({ refused: "unreadable" });
  // The two of Kestrel Maps join, and the Stop comes before anything compared them.
  await flow.here(again);
  const unjudged = async () =>
    titlesOf((await look(search)).jobs.filter(({ verdict }) => verdict === null));
  assert.deepEqual([await unjudged(), stops.length], [["Map Editor", "Map Tester"], 1]);
  // The pages alone, and then with the other employer, whose jobs are all in the list.
  page.reads = (had) => pageOf([5, 1], { address: MAPS_AT, had });
  const { followed: _theirs, ...alone } = again;
  await flow.here(alone);
  assert.deepEqual([await unjudged(), turnsSince()], [["Map Editor", "Map Tester"], 3]);
  const other = asks(employers.slice(1), { search: String(search) });
  await flow.here({ ...other, again: true });
  assert.deepEqual(await unjudged(), ["Map Editor", "Map Tester"]);
  // The list's own press still compares them.
  started(await flow.judge(String(search)));
  assert.deepEqual(await unjudged(), []);
});

void test("jobs of employers go into no other list", async () => {
  const { flow, workspace, employers, waits } = await following();
  const other = await workspace(addLook("Maps", []));
  const into = { ...asks(employers, { search: String(other) }), again: true };
  await assert.rejects(flow.here(into), /their own list alone/);
  assert.equal(await waits(), 3);
});
