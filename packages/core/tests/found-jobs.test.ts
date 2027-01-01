// The jobs of a list, each once, with the person's no and their applications (ARCHITECTURE §6.6).
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication } from "../src/applications.ts";
import { sayNo } from "../src/job-standing.ts";
import {
  addLook,
  addWish,
  beginRead,
  keepRead,
  lookOf,
  type ReadJob,
  toJudge,
  toStart,
} from "../src/job-looks.ts";
import { removeSearch } from "../src/searches.ts";
import { inStore, KESTREL } from "./filling.ts";
import { inFolder } from "./folder.ts";

const JOB: ReadJob = {
  address: "https://jobs.example.com/1",
  title: "Frontend Engineer",
  company: "Kestrel Maps",
  place: "Berlin",
  pay: "",
  words: "Frontend Engineer Kestrel Maps Berlin",
  wishes: {},
  facts: [],
};
const ON_BOARD: ReadJob = {
  ...JOB,
  address: "https://board.example.com/kestrel-77",
  title: "Frontend Engineer (m/w/d)",
  company: "Kestrel Maps GmbH",
  place: "Berlin, Germany",
};

/** Reads the page `at` with those jobs, and answers how many were new. */
async function reads(folder: string, search: number, jobs: readonly ReadJob[], at = "jobs") {
  const address = `https://${at}.example.com/list`;
  await inStore(folder, beginRead(search, { address, title: "Jobs", profile: "work" }));
  const page = { jobs, questions: [], total: null, unlinked: 0 };
  return inStore(folder, keepRead(search, { ...page, onPage: jobs.length, leftOnPage: 0 }));
}
const added = (folder: string) => inStore(folder, addLook("Maps", ["Berlin"]));
const jobsNow = async (folder: string, search: number) =>
  (await inStore(folder, lookOf(search))).jobs;
const placesIn = (jobs: Awaited<ReturnType<typeof jobsNow>>) =>
  jobs.map(({ address, places }) => [address, ...places.map((place) => place.address)]);

void test("a job on two sites is one row with both places, and counts once", () =>
  inFolder(async (folder) => {
    const search = await added(folder);
    assert.equal(await reads(folder, search, [JOB]), 1);
    assert.equal(await reads(folder, search, [ON_BOARD], "board"), 0);
    const both = [[JOB.address, ON_BOARD.address]];
    assert.deepEqual(placesIn(await jobsNow(folder, search)), both);
    // Either page read again changes nothing.
    assert.equal(await reads(folder, search, [ON_BOARD], "board"), 0);
    assert.equal(await reads(folder, search, [JOB]), 0);
    assert.deepEqual(placesIn(await jobsNow(folder, search)), both);
    await inStore(folder, removeSearch(search));
  }));

const titled = (job: ReadJob, title: string) => ({ ...job, title });

void test("two jobs that ask for other driving licences stay two on two sites", () =>
  inFolder(async (folder) => {
    const search = await added(folder);
    await reads(folder, search, [titled(JOB, "Driver (B/C)")]);
    assert.equal(await reads(folder, search, [titled(ON_BOARD, "Driver (C/D)")], "board"), 1);
    assert.equal((await jobsNow(folder, search)).length, 2);
  }));

void test("an application from a followed link has the place its job's list said", () =>
  inFolder(async (folder) => {
    const first = await added(folder);
    await reads(folder, first, [JOB]);
    const link = `${JOB.address}?utm_source=mail`;
    const { company, title: roleTitle } = JOB;
    const from = { ...KESTREL, company, roleTitle, sourceUrl: link };
    await inStore(folder, addApplication(from));
    const other = await added(folder);
    await reads(folder, other, [ON_BOARD], "board");
    assert.equal((await jobsNow(folder, other))[0]?.application, 1);
  }));

void test("two jobs of one site stay two, and so does one that is like both of them", () =>
  inFolder(async (folder) => {
    const search = await added(folder);
    const second = { ...JOB, address: "https://jobs.example.com/2" };
    assert.equal(await reads(folder, search, [JOB, second]), 2);
    assert.equal(await reads(folder, search, [ON_BOARD], "board"), 1);
    assert.equal((await jobsNow(folder, search)).length, 3);
  }));

void test("a job the person said no to stays out, under any other link, until they take it back", () =>
  inFolder(async (folder) => {
    const search = await added(folder);
    await reads(folder, search, [JOB]);
    const [job] = await jobsNow(folder, search);
    assert.ok(job);
    await inStore(folder, sayNo(search, job.id, true));
    // The site posts it anew, and another one lists it too.
    const anew = { ...JOB, address: "https://jobs.example.com/9" };
    assert.equal(await reads(folder, search, [anew, ON_BOARD]), 0);
    const [now, ...others] = await jobsNow(folder, search);
    assert.deepEqual([now?.no, others.length], [true, 0]);
    // It is neither compared nor started, also once every job is compared again.
    await inStore(folder, addWish(search, "Remote"));
    assert.deepEqual(await inStore(folder, toJudge(search)), []);
    assert.deepEqual(await inStore(folder, toStart(search, [job.id])), []);
    // Another search asked nothing about it.
    const other = await added(folder);
    await inStore(folder, sayNo(other, job.id, false));
    assert.equal((await jobsNow(folder, search))[0]?.no, true);
    await inStore(folder, sayNo(search, job.id, false));
    assert.equal((await inStore(folder, toStart(search, [job.id]))).length, 1);
  }));

void test("a job with another pay is a new one, though the person said no to its like", () =>
  inFolder(async (folder) => {
    const search = await added(folder);
    await reads(folder, search, [JOB]);
    await inStore(folder, sayNo(search, 1, true));
    const better = { ...JOB, address: "https://jobs.example.com/9", pay: "€90,000" };
    assert.equal(await reads(folder, search, [better]), 1);
  }));

void test("a job knows its application by any of its addresses, and by its words on another site", () =>
  inFolder(async (folder) => {
    const search = await added(folder);
    await reads(folder, search, [JOB]);
    await reads(folder, search, [ON_BOARD], "board");
    const application = await inStore(
      folder,
      addApplication({ ...KESTREL, sourceUrl: `${ON_BOARD.address}?utm_source=mail` }),
    );
    const applicationIn = async (of: number) => (await jobsNow(folder, of))[0]?.application;
    assert.equal(await applicationIn(search), application);
    // It also says how far that came, as an application that was sent is on no list of the frame.
    assert.equal((await jobsNow(folder, search))[0]?.came, "in_progress");
    // The way to apply that the agent found counts too.
    const other = await added(folder);
    const own = { ...JOB, address: "https://kestrel.example/careers/7", place: "Remote" };
    await reads(folder, other, [own]);
    assert.equal(await applicationIn(other), null);
    const applies = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE applications SET apply_url = ${own.address}`;
    });
    await inStore(folder, applies);
    assert.equal(await applicationIn(other), application);
  }));

void test("a pasted job link takes its place from the newest listing at that address", () =>
  inFolder(async (folder) => {
    await reads(folder, await added(folder), [JOB]);
    await reads(folder, await added(folder), [{ ...JOB, place: "Paris" }]);
    const application = await inStore(
      folder,
      addApplication({
        ...KESTREL,
        sourceUrl: JOB.address,
        company: JOB.company,
        roleTitle: JOB.title,
      }),
    );
    const other = await added(folder);
    await reads(folder, other, [{ ...ON_BOARD, place: "Paris" }], "board");
    assert.equal((await jobsNow(folder, other))[0]?.application, application);
  }));

void test("the words of an application count where the list that gave it says the same place", () =>
  inFolder(async (folder) => {
    const search = await added(folder);
    await reads(folder, search, [JOB]);
    const named = {
      ...KESTREL,
      sourceUrl: JOB.address,
      company: JOB.company,
      roleTitle: JOB.title,
    };
    const application = await inStore(folder, addApplication(named));
    const other = await added(folder);
    const munich = { ...ON_BOARD, address: "https://board.example.com/munich", place: "Munich" };
    await reads(folder, other, [ON_BOARD, munich], "board");
    assert.deepEqual(
      (await jobsNow(folder, other)).map((job) => job.application),
      [application, null],
    );
    // With no place on either side, the same words may be another city's job.
    const nowhere = { ...named, sourceUrl: "https://elsewhere.example.com/7" };
    await inStore(folder, addApplication({ ...nowhere, roleTitle: "Tile Engineer" }));
    const silent = {
      ...ON_BOARD,
      title: "Tile Engineer",
      place: "",
      address: "https://b.example/1",
    };
    const fourth = await added(folder);
    await reads(folder, fourth, [silent], "b");
    assert.equal((await jobsNow(folder, fourth))[0]?.application, null);
    // One site tells its own jobs apart by their links.
    const third = await added(folder);
    await reads(folder, third, [{ ...JOB, address: "https://jobs.example.com/5" }]);
    assert.equal((await jobsNow(folder, third))[0]?.application, null);
  }));

void test("a listing that changed to another job takes no job with the words it had, in either order", () =>
  inFolder(async (folder) => {
    for (const changedFirst of [true, false]) {
      const search = await added(folder);
      await reads(folder, search, [JOB]);
      const changed = { ...titled(JOB, "Accountant"), words: "Accountant Kestrel Maps Berlin" };
      const jobs = changedFirst ? [changed, ON_BOARD] : [ON_BOARD, changed];
      assert.equal(await reads(folder, search, jobs, "board"), 1);
      assert.deepEqual(
        (await jobsNow(folder, search)).map(({ title, places }) => [title, places.length]),
        [
          ["Accountant", 0],
          [ON_BOARD.title, 0],
        ],
      );
      await inStore(folder, removeSearch(search));
    }
  }));
