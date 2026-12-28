// The one standing of a job wherever it is met (ARCHITECTURE §6.4 and §6.6): in every list and on the
// employers' page, whichever of them had it first. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { addApplication } from "../src/applications.ts";
import {
  dismissJob,
  followEmployer,
  type FoundJob,
  keepJobs,
  listEmployers,
  newPostings,
  stopFollowing,
  takeJob,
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
  if (host !== "jobs.lever.example" || job === undefined) return undefined;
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
  const id = await on(folder, followEmployer(lever));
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
    assert.equal(await on(folder, takeJob(1)), undefined);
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
    assert.equal(await on(folder, takeJob(1)), undefined);
  }));

void test("two addresses of one job on an employer's system are one row", () =>
  inFolder(async (folder) => {
    const { search, fresh } = await listWith(folder, [jobAt(PAGE), jobAt(FORM)]);
    assert.equal(fresh, 1);
    const [row, ...others] = await rowsOf(folder, search);
    assert.deepEqual([row?.address, row?.places.map(({ address }) => address)], [PAGE, [FORM]]);
    assert.equal(others.length, 0);
  }));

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

void test("a repost under a new id stays refused, though the AI read the pay of the first", () =>
  inFolder(async (folder) => {
    const { search } = await listWith(folder, [jobAt(PAGE, { ...NAMED, pay: "€60,000" })]);
    await on(folder, sayNo(search, 1, true));
    const anew = jobAt("https://jobs.lever.example/kestrel-maps/k-9", NAMED);
    assert.equal(await on(folder, beginFollowed(search, [anew])), 0);
    assert.deepEqual(await refusedIn(folder, search), [true]);
    // It is refused in every other list too, as its place is.
    const other = await listWith(folder, [jobAt(anew.address)]);
    assert.deepEqual(await refusedIn(folder, other.search), [true]);
    // One whose page says another pay is a new job.
    const better = jobAt("https://jobs.lever.example/kestrel-maps/k-10", {
      ...NAMED,
      pay: "€90,000",
    });
    assert.equal(await readsInto(folder, search, [better]), 1);
  }));
