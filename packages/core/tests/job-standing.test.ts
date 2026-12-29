// The one standing of a job wherever it is met (ARCHITECTURE §6.4 and §6.6): in every list and on the
// employers' page, whichever of them had it first. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication } from "../src/applications.ts";
import {
  dismissJob,
  followEmployer,
  type FoundJob,
  keepJobs,
  listEmployers,
  newPostings,
  stopFollowing,
  newJob,
} from "../src/followed-employers.ts";
import { beginFollowed, ensureFollowedLook } from "../src/followed-looks.ts";
import { addLook, beginRead, keepRead, listLooks, lookOf, toStart } from "../src/job-looks.ts";
import type { ReadJob } from "../src/found-jobs.ts";
import { keyOf, PlaceOf, sayNo } from "../src/job-standing.ts";
import { removeSearch } from "../src/searches.ts";
import { inStore, KESTREL } from "./filling.ts";
import { inFolder } from "./folder.ts";

const EDITOR: FoundJob = { job: "k-1", title: "Map Editor", place: "Berlin" };
const PAGE = "https://jobs.lever.example/kestrel-maps/k-1";
// The form of the same job, on an address that writes the employer's name with capitals.
const FORM = "https://jobs.lever.example/Kestrel-Maps/k-1/apply";

/** The place an address of the made-up system names, as the app tells it for the real ones. */
function placeOf(address: string): string | undefined {
  const { host, pathname } = new URL(address);
  const [board = "", job] = pathname.split("/").slice(1);
  if (!host.endsWith("lever.example") || job === undefined) return undefined;
  return keyOf({ system: "lever", board, job });
}
const on = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  inStore(folder, Effect.provideService(effect, PlaceOf, placeOf));

const jobAt = (address: string, more: Partial<ReadJob> = {}): ReadJob => ({
  address,
  title: "Map Editor",
  company: "",
  place: "",
  pay: "",
  words: "Map Editor",
  wishes: {},
  facts: [],
  ...more,
});

/** Reads a page with those jobs into a new list, and answers with its id and how many are new. */
async function listWith(folder: string, jobs: readonly ReadJob[]) {
  const search = await on(folder, addLook("Maps", []));
  const fresh = await readsInto(folder, search, jobs);
  return { search, fresh };
}
async function readsInto(folder: string, search: number, jobs: readonly ReadJob[]) {
  const page = { address: "https://jobs.example.com/list", title: "Jobs", profile: "work" };
  await on(folder, beginRead(search, page));
  const counts = { questions: [], total: null, unlinked: 0, leftOnPage: 0 };
  return on(folder, keepRead(search, { ...counts, jobs, onPage: jobs.length }));
}
const rowsOf = async (folder: string, search: number) => (await on(folder, lookOf(search))).jobs;
const refusedIn = async (folder: string, search: number) =>
  (await rowsOf(folder, search)).map(({ no }) => no);

/** Follows the employer, whose list held nothing yet. */
async function follows(folder: string) {
  const lever = {
    system: "lever",
    board: "kestrel-maps",
    name: "Kestrel Maps",
    words: "",
  } as const;
  const { id } = await on(folder, followEmployer(lever));
  await on(folder, keepJobs(id, []));
  return id;
}
const newOnes = async (folder: string) =>
  (await on(folder, listEmployers)).flatMap(({ jobs }) => jobs);
const applies = (folder: string, sourceUrl: string) =>
  on(folder, addApplication({ ...KESTREL, sourceUrl }));

void test("a job dismissed on the employers' page is refused in a list read before or after", () =>
  inFolder(async (folder) => {
    const employer = await follows(folder);
    await on(folder, keepJobs(employer, [EDITOR]));
    const before = await listWith(folder, [jobAt(FORM)]);
    const [job] = await newOnes(folder);
    assert.ok(job !== undefined);
    await on(folder, dismissJob(job.id));
    const after = await listWith(folder, [jobAt(PAGE)]);
    // One they said no to is no new job of the page.
    assert.deepEqual([before.fresh, after.fresh], [1, 0]);
    assert.deepEqual(await refusedIn(folder, before.search), [true]);
    assert.deepEqual(await refusedIn(folder, after.search), [true]);
    const fresh = (await on(folder, listLooks)).map((look) => [look.jobs, look.fresh]);
    assert.deepEqual(fresh, [
      [1, 0],
      [1, 0],
    ]);
    assert.deepEqual(await on(folder, toStart(after.search, [1, 2])), []);
    // The no outlives the employer's jobs, which go when they stop following it.
    await on(folder, stopFollowing(employer));
    assert.deepEqual(await refusedIn(folder, after.search), [true]);
  }));

void test("a no in a list holds for a job the employer's list gives only later, also without that list", () =>
  inFolder(async (folder) => {
    const { search } = await listWith(folder, [jobAt(FORM)]);
    await on(folder, sayNo(search, 1, true));
    const employer = await follows(folder);
    await on(folder, keepJobs(employer, [EDITOR]));
    assert.deepEqual(await newOnes(folder), []);
    assert.deepEqual(await on(folder, newPostings), []);
    assert.equal(await on(folder, newJob(1)), undefined);
    await on(folder, removeSearch(search));
    assert.deepEqual(await newOnes(folder), []);
  }));

void test("an undo of a no holds in every list and on the employers' page", () =>
  inFolder(async (folder) => {
    const employer = await follows(folder);
    await on(folder, keepJobs(employer, [EDITOR]));
    const one = await listWith(folder, [jobAt(PAGE)]);
    const two = await listWith(folder, [jobAt(FORM)]);
    const [first] = await rowsOf(folder, one.search);
    const [second] = await rowsOf(folder, two.search);
    assert.ok(first !== undefined && second !== undefined);
    await on(folder, sayNo(one.search, first.id, true));
    await on(folder, sayNo(two.search, second.id, true));
    assert.deepEqual(await newOnes(folder), []);
    await on(folder, sayNo(two.search, second.id, false));
    assert.deepEqual(await refusedIn(folder, one.search), [false]);
    assert.deepEqual(await refusedIn(folder, two.search), [false]);
    assert.equal((await newOnes(folder)).length, 1);
  }));

void test("a job with an application is started under every address of it, whoever read it first", () =>
  inFolder(async (folder) => {
    const employer = await follows(folder);
    await on(folder, keepJobs(employer, [EDITOR]));
    const before = await listWith(folder, [jobAt(FORM)]);
    const application = await applies(folder, PAGE);
    const after = await listWith(folder, [jobAt(FORM)]);
    for (const { search } of [before, after]) {
      const [row] = await rowsOf(folder, search);
      assert.deepEqual([row?.application, row?.came], [application, "in_progress"]);
      assert.deepEqual(await on(folder, toStart(search, [row?.id ?? 0])), []);
    }
    assert.deepEqual(await newOnes(folder), []);
    assert.equal(await on(folder, newJob(1)), undefined);
  }));

void test("two addresses of one job on an employer's system are one row", () =>
  inFolder(async (folder) => {
    const { search, fresh } = await listWith(folder, [jobAt(PAGE), jobAt(FORM)]);
    assert.equal(fresh, 1);
    const [row, ...others] = await rowsOf(folder, search);
    assert.deepEqual([row?.address, row?.places.map(({ address }) => address)], [PAGE, [FORM]]);
    assert.equal(others.length, 0);
  }));

const boardAt = (job: number) => `https://board.example.com/${String(job)}`;
const NAMED = { company: "Kestrel Maps", place: "Berlin" };

void test("a followed job that joins a refused or an applied row is so on the employers' page", () =>
  inFolder(async (folder) => {
    const employer = await follows(folder);
    const tester: FoundJob = { ...EDITOR, job: "k-2", title: "Map Tester" };
    await on(folder, keepJobs(employer, [EDITOR, tester]));
    const search = await on(folder, ensureFollowedLook("Followed", []));
    const board = "https://board.example.com/";
    const onBoard = [
      jobAt(`${board}1`, NAMED),
      jobAt(`${board}2`, { ...NAMED, title: "Map Tester" }),
    ];
    await readsInto(folder, search, onBoard);
    await on(folder, sayNo(search, 1, true));
    // They applied there, and the application names neither the employer nor its address.
    await applies(folder, `${board}2`);
    assert.equal((await newOnes(folder)).length, 2);
    const theirs = [
      jobAt(PAGE, NAMED),
      jobAt("https://jobs.lever.example/kestrel-maps/k-2", { ...NAMED, title: "Map Tester" }),
    ];
    assert.equal(await on(folder, beginFollowed(search, theirs)), 0);
    assert.deepEqual(await newOnes(folder), []);
  }));

void test("a job applied to on a job site is started by its employer's address alone, in every list", () =>
  inFolder(async (folder) => {
    const board = "https://board.example.com/1";
    const both = await listWith(folder, [jobAt(board, NAMED), jobAt(PAGE, NAMED)]);
    assert.equal(both.fresh, 1);
    // Another list has the employer's address, and says nothing of whose job it is.
    const other = await listWith(folder, [jobAt(FORM)]);
    const application = await applies(folder, board);
    const [row] = await rowsOf(folder, other.search);
    assert.deepEqual([row?.application, row?.came], [application, "in_progress"]);
    assert.deepEqual(await on(folder, toStart(other.search, [row?.id ?? 0])), []);
    const employer = await follows(folder);
    await on(folder, keepJobs(employer, [EDITOR]));
    assert.deepEqual(await newOnes(folder), []);
  }));

void test("a no to a job leaves its employer's other opening with the same words alone", () =>
  inFolder(async (folder) => {
    const employer = await follows(folder);
    const second = { ...EDITOR, job: "k-2" };
    await on(folder, keepJobs(employer, [EDITOR, second]));
    // The system shows the other one on the same host or on another of its own.
    for (const host of ["jobs", "boards"]) {
      const { search } = await listWith(folder, [jobAt(PAGE, NAMED)]);
      const [first] = await rowsOf(folder, search);
      assert.ok(first !== undefined);
      await on(folder, sayNo(search, first.id, true));
      const other = jobAt(`https://${host}.lever.example/kestrel-maps/k-2`, NAMED);
      assert.equal(await readsInto(folder, search, [other]), 1);
      assert.deepEqual(await refusedIn(folder, search), [true, false]);
    }
    assert.deepEqual(
      (await on(folder, newPostings)).map(({ job }) => job),
      ["k-2"],
    );
  }));

void test("two openings with the same words stay two jobs, and an application is for one of them", () =>
  inFolder(async (folder) => {
    // The employer's system shows them on two hosts of its own.
    const second = "https://boards.lever.example/kestrel-maps/k-2";
    const both = await listWith(folder, [jobAt(PAGE, NAMED), jobAt(second, NAMED)]);
    assert.equal(both.fresh, 2);
    const theirs = addApplication({
      ...KESTREL,
      company: NAMED.company,
      roleTitle: "Map Editor",
      location: NAMED.place,
      sourceUrl: PAGE,
    });
    const application = await on(folder, theirs);
    assert.deepEqual(
      (await rowsOf(folder, both.search)).map((row) => row.application),
      [application, null],
    );
  }));

void test("a job site's repost stays refused, though the AI read the pay of the first", () =>
  inFolder(async (folder) => {
    const { search } = await listWith(folder, [jobAt(boardAt(1), { ...NAMED, pay: "€60,000" })]);
    await on(folder, sayNo(search, 1, true));
    assert.equal(await readsInto(folder, search, [jobAt(boardAt(2), NAMED)]), 0);
    assert.deepEqual(await refusedIn(folder, search), [true]);
    // One whose page says another pay is a new job.
    assert.equal(
      await readsInto(folder, search, [jobAt(boardAt(3), { ...NAMED, pay: "€90,000" })]),
      1,
    );
  }));

void test("a no from before the app kept places outlives its list", () =>
  inFolder(async (folder) => {
    const { search } = await listWith(folder, [jobAt(PAGE)]);
    await on(folder, sayNo(search, 1, true));
    const forgets = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`DELETE FROM refused_jobs`;
    });
    await on(folder, forgets);
    await on(folder, removeSearch(search));
    const later = await listWith(folder, [jobAt(FORM)]);
    assert.deepEqual(await refusedIn(folder, later.search), [true]);
  }));

void test("a job is new again once its application is deleted, as it is in the lists", () =>
  inFolder(async (folder) => {
    const employer = await follows(folder);
    await on(folder, keepJobs(employer, [EDITOR]));
    assert.equal((await on(folder, newJob(1)))?.job, "k-1");
    const application = await applies(folder, PAGE);
    assert.equal(await on(folder, newJob(1)), undefined);
    const deletes = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`DELETE FROM applications WHERE id = ${application}`;
    });
    await on(folder, deletes);
    assert.equal((await newOnes(folder)).length, 1);
  }));
