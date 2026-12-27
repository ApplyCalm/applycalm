// A list of jobs that goes on over more pages, as a press of the person's reads it (ARCHITECTURE
// §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addLook,
  beginRead,
  keepRead,
  lookOf,
  type ReadJob,
  stopLeftLooks,
} from "../src/job-looks.ts";
import { endRead, leftList, morePart, nextPage } from "../src/look-more.ts";
import { beginSearch, keepPages } from "../src/look-pages.ts";
import { atTime, inStore, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const pageAt = (page: number) => ({
  address: `https://jobs.example.com/list?page=${String(page)}`,
  title: `Map jobs, page ${String(page)}`,
});
const FIRST = { ...pageAt(1), profile: "work" };
const job = (at: number): ReadJob => ({
  address: `https://jobs.example.com/job/${String(at)}`,
  title: `Map editor ${String(at)}`,
  company: "",
  place: "",
  pay: "",
  words: "Map editor",
  wishes: {},
  facts: [],
});
const read = (jobs: readonly number[], total: number | null = null) => ({
  jobs: jobs.map(job),
  questions: [],
  total,
  unlinked: 0,
  onPage: jobs.length,
  leftOnPage: 0,
});

const reading = async (folder: string) => {
  const search = await inStore(folder, addLook("Maps", ["Berlin"]));
  await inStore(folder, beginSearch(search));
  await inStore(folder, keepPages(search, [{ ...pageAt(1), why: "Lists such jobs" }]));
  await atTime(folder, NOW, beginRead(search, FIRST));
  return search;
};

void test("the jobs of every page of a press count together, and each page is noted", () =>
  inFolder(async (folder) => {
    const search = await reading(folder);
    await inStore(folder, keepRead(search, { ...read([1, 2], 90), readsOn: true }));
    const first = await inStore(folder, lookOf(search));
    // It may go on until the app knows better, so a stop or a crash leaves the way on.
    assert.deepEqual(
      [first.stage, first.found, first.pagesRead, first.goesOn],
      ["reading", 2, 1, "more"],
    );
    await inStore(folder, nextPage(search, pageAt(2)));
    // The second page repeats a job, and does not say how many there are.
    await inStore(folder, keepRead(search, { ...read([2, 3]), later: true, readsOn: true }));
    await inStore(folder, endRead(search, "end"));
    const look = await inStore(folder, lookOf(search));
    assert.deepEqual(
      [look.stage, look.found, look.pagesRead, look.goesOn, look.total, look.jobs.length],
      ["judging", 3, 2, "end", 90, 3],
    );
    assert.deepEqual([look.pageUrl, look.pageTitle], [pageAt(2).address, pageAt(2).title]);
    // The page the web search listed stands for its whole list.
    assert.deepEqual(
      look.pages.map(({ jobs, last, title }) => [jobs, last, title]),
      [[3, true, FIRST.title]],
    );
  }));

void test("a press to read on counts anew and still belongs to the listed page", () =>
  inFolder(async (folder) => {
    const search = await reading(folder);
    await inStore(folder, keepRead(search, read([1, 2], 90)));
    await inStore(folder, endRead(search, "more"));
    await atTime(folder, NOW, beginRead(search, { ...pageAt(2), profile: "work", later: true }));
    const begun = await inStore(folder, lookOf(search));
    assert.deepEqual([begun.found, begun.pagesRead, begun.goesOn], [0, 1, null]);
    await inStore(folder, keepRead(search, { ...read([3]), later: true }));
    const look = await inStore(folder, lookOf(search));
    assert.deepEqual([look.stage, look.found, look.total], ["judging", 1, 90]);
    assert.deepEqual(
      look.pages.map(({ jobs, last }) => [jobs, last]),
      [[3, true]],
    );
  }));

void test("the person's press in the page is noted at once, and what was read is still kept", () =>
  inFolder(async (folder) => {
    const search = await reading(folder);
    await inStore(folder, leftList(search, "taken"));
    assert.equal((await inStore(folder, lookOf(search))).goesOn, "taken");
    await inStore(folder, keepRead(search, { ...read([1]), readsOn: true }));
    const kept = await inStore(folder, lookOf(search));
    assert.deepEqual([kept.goesOn, kept.jobs.length], ["taken", 1]);
    // Once the reading has ended, the tab says nothing more of it.
    await inStore(folder, endRead(search, "end"));
    await inStore(folder, leftList(search, "away"));
    assert.equal((await inStore(folder, lookOf(search))).goesOn, "end");
  }));

void test("a page counts as read only once a turn read it to its end", () =>
  inFolder(async (folder) => {
    const search = await reading(folder);
    const isRead = async () => (await inStore(folder, lookOf(search))).pageRead;
    assert.equal(await isRead(), false);
    await inStore(folder, keepRead(search, { ...read([1, 2]), leftOnPage: 3 }));
    assert.equal(await isRead(), false, "it has jobs left");
    await inStore(folder, keepRead(search, { ...read([3]), later: true }));
    assert.equal(await isRead(), true);
    await inStore(folder, morePart(search));
    assert.equal(await isRead(), false, "it shows a part nobody read");
    await inStore(folder, keepRead(search, { ...read([4]), later: true }));
    await inStore(folder, nextPage(search, pageAt(2)));
    assert.equal(await isRead(), false);
    await inStore(folder, keepRead(search, { ...read([5]), later: true }));
    await atTime(folder, NOW, beginRead(search, FIRST));
    assert.equal(await isRead(), false);
  }));

void test("a listed page read again keeps the jobs its later parts gave", () =>
  inFolder(async (folder) => {
    const search = await reading(folder);
    await inStore(folder, keepRead(search, read([1, 2])));
    await inStore(folder, keepRead(search, { ...read([3, 4]), later: true }));
    await atTime(folder, NOW, beginRead(search, FIRST));
    await inStore(folder, keepRead(search, read([1, 2])));
    const { pages } = await inStore(folder, lookOf(search));
    assert.deepEqual(
      pages.map(({ jobs }) => jobs),
      [4],
    );
  }));

void test("a list the app left as it closed may go on", () =>
  inFolder(async (folder) => {
    const search = await reading(folder);
    await inStore(folder, keepRead(search, { ...read([1]), readsOn: true }));
    await atTime(folder, NOW, stopLeftLooks);
    const { stage, goesOn } = await inStore(folder, lookOf(search));
    assert.deepEqual([stage, goesOn], ["stopped", "more"]);
  }));
