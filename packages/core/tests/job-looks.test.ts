// The lists of jobs an agent read for a person, kept in the job search they belong to
// (ARCHITECTURE §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication } from "../src/applications.ts";
import { addCv } from "../src/cvs.ts";
import { removeCv } from "../src/remove-cv.ts";
import { deleteApplication } from "../src/delete.ts";
import { join } from "node:path";
import {
  addLook,
  addWish,
  beginJudge,
  beginRead,
  endLook,
  forgetAsked,
  type JudgedJob,
  keepJudged,
  keepRead,
  listLooks,
  lookOf,
  type ReadJob,
  setFilter,
  setWish,
  stopLeftLooks,
  toJudge,
  toStart,
} from "../src/job-looks.ts";
import { agreeToSite, forgetSite, listSites, siteAgreed } from "../src/look-sites.ts";
import { listSearches, removeSearch, SearchNotFound } from "../src/searches.ts";
import { atTime, failure, inStore, KESTREL, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const REMOTE = "Berlin or remote";
const PAGE = {
  address: "https://jobs.example.com/list?q=maps",
  title: "Map jobs",
  profile: "work",
};
const MAPS: ReadJob = {
  address: "https://jobs.example.com/maps-1",
  title: "Frontend Engineer, Maps",
  company: "Kestrel Maps",
  place: "Berlin",
  pay: "",
  words: "Frontend Engineer, Maps Kestrel Maps Berlin TypeScript every day",
  wishes: { [REMOTE]: "yes" },
  facts: [{ label: "German", kind: "plus", quote: "TypeScript every day" }],
};
const ARABIC: ReadJob = {
  address: "https://jobs.example.com/maps-2",
  title: "مهندس واجهات",
  company: "دار الخرائط",
  place: "القاهرة",
  pay: "٤٠ ألف جنيه",
  words: "مهندس واجهات دار الخرائط القاهرة ٤٠ ألف جنيه",
  wishes: { [REMOTE]: "no" },
  facts: [],
};
const read = (jobs: readonly ReadJob[], questions: readonly string[] = []) => ({
  jobs,
  questions,
  total: 310,
  unlinked: 2,
  onPage: 2,
  leftOnPage: 60,
});
const JUDGED: JudgedJob = {
  verdict: "good",
  fits: { text: "You write TypeScript", quote: "TypeScript every day" },
  gap: null,
  cv: null,
};

const CV = {
  name: "Maps",
  language: "en",
  title: "",
  summary: "",
  entryIds: [],
  template: "clean-classic",
} as const;

/** A search whose page was read at NOW and gave both jobs. */
async function looked(folder: string) {
  const search = await inStore(folder, addLook("Maps", [REMOTE]));
  await atTime(folder, NOW, beginRead(search, PAGE));
  await atTime(folder, NOW, keepRead(search, read([MAPS, ARABIC], ["German"])));
  return search;
}

void test("a new look is a job search of the app, with its wishes and nothing read", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", [REMOTE, "From €70,000 a year"]));
    assert.deepEqual(await inStore(folder, listSearches), [{ id: search, name: "Maps" }]);
    assert.deepEqual(await inStore(folder, lookOf(search)), {
      id: search,
      name: "Maps",
      wishes: [
        { text: REMOTE, on: true },
        { text: "From €70,000 a year", on: true },
      ],
      filters: [],
      stage: "new",
      problem: null,
      resetsAt: null,
      pageUrl: null,
      pageTitle: null,
      profile: null,
      lookedAt: null,
      endedAt: null,
      found: 0,
      pagesRead: 1,
      goesOn: null,
      compared: null,
      total: null,
      unlinked: 0,
      onPage: 0,
      leftOnPage: 0,
      pageRead: false,
      searched: false,
      searchedAt: null,
      againAt: null,
      againOf: null,
      againFrom: null,
      follows: false,
      otherWords: false,
      pages: [],
      jobs: [],
    });
    assert.ok((await failure(folder, lookOf(search + 1))) instanceof SearchNotFound);
  }));

void test("a page read keeps its jobs in their order, its count and the questions to ask", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    const look = await inStore(folder, lookOf(search));
    assert.equal(look.stage, "judging");
    assert.deepEqual(
      [look.pageUrl, look.pageTitle, look.profile, look.lookedAt, look.total, look.unlinked],
      [PAGE.address, PAGE.title, "work", new Date(NOW).toISOString(), 310, 2],
    );
    assert.deepEqual(look.filters, [{ label: "German", keep: "ask" }]);
    assert.deepEqual(
      look.jobs.map(({ id: _id, ...job }) => job),
      [MAPS, ARABIC].map((job) => ({
        ...job,
        verdict: null,
        fits: null,
        gap: null,
        cv: null,
        no: false,
        fresh: true,
        places: [],
        application: null,
        came: null,
      })),
    );
  }));

void test("the same address on a second page is one row, which keeps what was judged", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    const [first] = (await inStore(folder, lookOf(search))).jobs;
    assert.ok(first);
    await inStore(folder, keepJudged(search, new Map([[first.id, JUDGED]])));
    await inStore(folder, setFilter(search, { label: "German", keep: "out" }));
    const again = { ...MAPS, pay: "€72,000" };
    const third = { ...MAPS, address: "https://jobs.example.com/maps-3" };
    await inStore(folder, keepRead(search, read([again, third], ["German", "Agency"])));
    const look = await inStore(folder, lookOf(search));
    assert.deepEqual(
      look.jobs.map(({ address, pay, verdict }) => [address, pay, verdict]),
      [
        [MAPS.address, "€72,000", "good"],
        [ARABIC.address, ARABIC.pay, null],
        [third.address, "", null],
      ],
    );
    // What the person answered stays answered.
    assert.deepEqual(look.filters, [
      { label: "German", keep: "out" },
      { label: "Agency", keep: "ask" },
    ]);
  }));

void test("a job whose words changed on the page is judged again", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    const cv = await inStore(folder, addCv(CV));
    const [first] = (await inStore(folder, lookOf(search))).jobs;
    assert.ok(first);
    await inStore(folder, keepJudged(search, new Map([[first.id, { ...JUDGED, cv }]])));
    await inStore(folder, keepRead(search, read([{ ...MAPS, words: "Now something else" }])));
    const [now] = (await inStore(folder, lookOf(search))).jobs;
    assert.deepEqual([now?.verdict, now?.fits, now?.gap, now?.cv], [null, null, null, null]);
  }));

void test("what the judging turn says is kept for the jobs of that search alone", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    const other = await looked(folder);
    const [first, second] = await inStore(folder, toJudge(search));
    assert.ok(first && second);
    const gap = { text: "Asks for Arabic", quote: "مهندس واجهات" };
    const out: JudgedJob = { verdict: "out", fits: null, gap, cv: null };
    const cv = await inStore(folder, addCv(CV));
    const good = { ...JUDGED, cv };
    const judged = new Map([
      [first.id, good],
      [second.id, out],
    ]);
    await inStore(folder, keepJudged(other, judged));
    assert.equal((await inStore(folder, toJudge(search))).length, 2);
    await inStore(folder, keepJudged(search, judged));
    assert.deepEqual(await inStore(folder, toJudge(search)), []);
    const said = async () =>
      (await inStore(folder, lookOf(search))).jobs.map(
        ({ verdict, fits, gap: lacks, cv: best }) => ({ verdict, fits, gap: lacks, cv: best }),
      );
    assert.deepEqual(await said(), [good, out]);
    // A CV the person removed since is named no more.
    await inStore(folder, removeCv(cv));
    assert.deepEqual(await said(), [JUDGED, out]);
  }));

void test("a pasted link with marks of its own is the application of its job", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    const pasted = (address: string) =>
      inStore(
        folder,
        addApplication({
          company: null,
          roleTitle: null,
          location: null,
          sourceUrl: address,
          status: "in_progress",
        }),
      );
    await pasted(`${MAPS.address}?utm_source=letter`);
    const latest = await pasted(`${MAPS.address}?trk=mail`);
    const { jobs } = await inStore(folder, lookOf(search));
    assert.deepEqual(
      jobs.map(({ application }) => application),
      [latest, null],
    );
    const ids = jobs.map(({ id }) => id);
    assert.deepEqual(
      (await inStore(folder, toStart(search, ids))).map(({ address }) => address),
      [ARABIC.address],
    );
  }));

void test("a wish goes off and on, and a filter is set, changed and taken off", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    await inStore(folder, setWish(search, REMOTE, false));
    await inStore(folder, setFilter(search, { label: "German", keep: "plus" }));
    await inStore(folder, setFilter(search, { label: "Agency", keep: "out" }));
    const changed = await inStore(folder, lookOf(search));
    assert.deepEqual(changed.wishes, [{ text: REMOTE, on: false }]);
    assert.deepEqual(changed.filters, [
      { label: "German", keep: "plus" },
      { label: "Agency", keep: "out" },
    ]);
    await inStore(folder, setWish(search, REMOTE, true));
    await inStore(folder, setFilter(search, { label: "German", keep: "show" }));
    const back = await inStore(folder, lookOf(search));
    assert.deepEqual(back.wishes, [{ text: REMOTE, on: true }]);
    assert.deepEqual(back.filters[0], { label: "German", keep: "show" });
  }));

void test("a wish added to a list has every job judged again, and one it has goes on", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    const { jobs } = await inStore(folder, lookOf(search));
    const said = { verdict: "good", fits: null, gap: null, cv: null } as const;
    await inStore(folder, keepJudged(search, new Map(jobs.map(({ id }) => [id, said]))));
    await inStore(folder, setWish(search, REMOTE, false));
    await inStore(folder, addWish(search, REMOTE));
    assert.deepEqual(await inStore(folder, toJudge(search)), []);
    await inStore(folder, addWish(search, "Four days a week"));
    assert.equal((await inStore(folder, toJudge(search))).length, jobs.length);
    assert.deepEqual((await inStore(folder, lookOf(search))).wishes, [
      { text: REMOTE, on: true },
      { text: "Four days a week", on: true },
    ]);
  }));

void test("a job is ready to start until an application stands on its address", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    const { jobs } = await inStore(folder, lookOf(search));
    const ids = jobs.map(({ id }) => id);
    const ready = Effect.map(toStart(search, ids), (all) => all.map(({ title }) => title));
    assert.deepEqual(await inStore(folder, ready), [MAPS.title, ARABIC.title]);
    const application = await inStore(
      folder,
      addApplication({ ...KESTREL, sourceUrl: MAPS.address }),
    );
    assert.deepEqual(await inStore(folder, ready), [ARABIC.title]);
    assert.equal((await inStore(folder, lookOf(search))).jobs[0]?.application, application);
    // Once the person deletes the application, they may choose the job again.
    await inStore(folder, deleteApplication(folder, application, join(folder, "aside")));
    assert.deepEqual(await inStore(folder, ready), [MAPS.title, ARABIC.title]);
    const other = await inStore(folder, addLook("Other", []));
    assert.deepEqual(await inStore(folder, toStart(other, ids)), []);
  }));

void test("a look says how it ended, and one cut short by a closed app is stopped", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    const resetsAt = "2026-12-03T18:00:00.000Z";
    await inStore(folder, endLook(search, { stage: "failed", problem: "usageLimit", resetsAt }));
    const ended = await inStore(folder, lookOf(search));
    assert.deepEqual(
      [ended.stage, ended.problem, ended.resetsAt],
      ["failed", "usageLimit", resetsAt],
    );
    await inStore(folder, stopLeftLooks);
    assert.equal((await inStore(folder, lookOf(search))).stage, "failed");
    await atTime(folder, NOW, beginRead(search, PAGE));
    const begun = await inStore(folder, lookOf(search));
    assert.deepEqual([begun.stage, begun.problem, begun.resetsAt], ["reading", null, null]);
    await inStore(folder, stopLeftLooks);
    assert.equal((await inStore(folder, lookOf(search))).stage, "stopped");
  }));

const at = (ms: number) => new Date(ms).toISOString();

/** What the last work of a look came to, and when it ended. */
const lastOf = async (folder: string, search: number) => {
  const { found, compared, endedAt } = await inStore(folder, lookOf(search));
  return { found, compared, endedAt };
};

void test("a second reading counts its new jobs alone, and a comparison what it compared", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    assert.deepEqual(await lastOf(folder, search), { found: 2, compared: null, endedAt: null });
    await atTime(folder, NOW + 1000, endLook(search, { stage: "done" }));
    assert.equal((await lastOf(folder, search)).endedAt, at(NOW + 1000));
    await atTime(folder, NOW + 2000, beginRead(search, PAGE));
    assert.deepEqual(await lastOf(folder, search), { found: 0, compared: null, endedAt: null });
    const third = { ...MAPS, address: "https://jobs.example.com/maps-3" };
    await inStore(folder, keepRead(search, read([MAPS, third])));
    assert.equal((await lastOf(folder, search)).found, 1);
    await atTime(folder, NOW + 3000, endLook(search, { stage: "done" }));
    await inStore(folder, beginJudge(search));
    assert.deepEqual(await lastOf(folder, search), { found: 1, compared: 0, endedAt: null });
    const [first] = await inStore(folder, toJudge(search));
    assert.ok(first);
    await inStore(folder, keepJudged(search, new Map([[first.id, JUDGED]])));
    await atTime(folder, NOW + 4000, endLook(search, { stage: "done" }));
    assert.deepEqual(await lastOf(folder, search), {
      found: 1,
      compared: 1,
      endedAt: at(NOW + 4000),
    });
  }));

void test("a question of a look goes once another one begins or the app closed", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    const other = await inStore(folder, addLook("Other", []));
    const problem = async () => (await inStore(folder, lookOf(search))).problem;
    for (const goes of [beginRead(other, PAGE), beginJudge(other), stopLeftLooks, forgetAsked]) {
      await inStore(folder, endLook(search, { stage: "stopped", problem: "asks" }));
      assert.equal(await problem(), "asks");
      await inStore(folder, goes);
      assert.equal(await problem(), null);
    }
  }));

void test("the start page lists each look with its page and jobs, the one read last first", () =>
  inFolder(async (folder) => {
    const first = await looked(folder);
    const second = await inStore(folder, addLook("Not read", []));
    const third = await inStore(folder, addLook("Later", []));
    const later = { ...PAGE, address: "https://jobs.example.com/list?q=design" };
    await atTime(folder, NOW + 1000, beginRead(third, later));
    assert.deepEqual(
      (await inStore(folder, listLooks)).map(({ id, jobs, stage, pageUrl }) => [
        id,
        jobs,
        stage,
        pageUrl,
      ]),
      [
        [third, 0, "reading", later.address],
        [first, 2, "judging", PAGE.address],
        [second, 0, "new", null],
      ],
    );
  }));

void test("removing the job search removes its list", () =>
  inFolder(async (folder) => {
    const search = await looked(folder);
    await inStore(folder, removeSearch(search));
    assert.deepEqual(await inStore(folder, listLooks), []);
    assert.ok((await failure(folder, lookOf(search))) instanceof SearchNotFound);
  }));

void test("a site is agreed to once, by its own name alone", () =>
  inFolder(async (folder) => {
    assert.equal(await inStore(folder, siteAgreed("jobs.example.com")), false);
    await inStore(folder, agreeToSite("jobs.example.com"));
    await inStore(folder, agreeToSite("jobs.example.com"));
    assert.equal(await inStore(folder, siteAgreed("jobs.example.com")), true);
    assert.equal(await inStore(folder, siteAgreed("other.example.com")), false);
    assert.deepEqual(await inStore(folder, listSites), ["jobs.example.com"]);
    await inStore(folder, forgetSite("jobs.example.com"));
    assert.equal(await inStore(folder, siteAgreed("jobs.example.com")), false);
  }));
