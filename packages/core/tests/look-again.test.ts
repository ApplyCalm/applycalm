// What a search keeps so its lists can be looked at again (ARCHITECTURE §6.6). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { sayNo } from "../src/found-jobs.ts";
import {
  addLook,
  beginJudge,
  beginRead,
  endLook,
  keepRead,
  listLooks,
  lookOf,
  type ReadJob,
} from "../src/job-looks.ts";
import { noteTrouble, pagesAgain, seeList } from "../src/look-again.ts";
import { endRead } from "../src/look-more.ts";
import { keepPages } from "../src/look-pages.ts";
import { atTime, inStore, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const LIST = "https://jobs.example.com/search?q=maps";
const jobAt = (at: number): ReadJob => ({
  address: `https://jobs.example.com/${String(at)}`,
  title: `Editor ${String(at)}`,
  company: "",
  place: "",
  pay: "",
  words: `Editor ${String(at)}`,
  wishes: {},
  facts: [],
});

interface Reading {
  readonly address?: string;
  readonly at?: number;
  readonly later?: boolean;
  readonly again?: { readonly at: number; readonly of: number; readonly begins: boolean };
}

/** Reads a list with those jobs `at` minutes after noon, to its end. */
async function reads(
  folder: string,
  search: number,
  jobs: readonly number[],
  { address = LIST, at = 0, ...how }: Reading = {},
) {
  const now = NOW + at * MINUTE;
  const page = { jobs: jobs.map(jobAt), questions: [], total: null, unlinked: 0, leftOnPage: 0 };
  const from = { address, title: "Map jobs", profile: "work", ...how };
  await atTime(folder, now, beginRead(search, from));
  await atTime(folder, now, keepRead(search, { ...page, onPage: jobs.length }));
  await atTime(folder, now, endRead(search, "end"));
  await atTime(folder, now, endLook(search, { stage: "done" }));
}
const lookNow = (folder: string, search: number) => inStore(folder, lookOf(search));
const freshIn = async (folder: string, search: number) =>
  (await lookNow(folder, search)).jobs.flatMap(({ title, fresh }) => (fresh ? [title] : []));
const waiting = async (folder: string) => (await inStore(folder, listLooks))[0]?.fresh;

void test("a page the person opened by themselves is one to look at again once it was read", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    const other = { address: "https://orchard.example.com/jobs", title: "Orchard", why: "" };
    await inStore(folder, beginRead(search, { address: LIST, title: "", profile: "work" }));
    // One that gave nothing is no page of the search.
    assert.deepEqual((await lookNow(folder, search)).pages, []);
    await reads(folder, search, [1, 2]);
    await inStore(folder, keepPages(search, [other]));
    const { pages } = await lookNow(folder, search);
    assert.deepEqual(
      pages.map(({ title, own, jobs, last }) => [title, own, jobs, last]),
      [
        ["Orchard", false, null, false],
        ["Map jobs", true, 2, true],
      ],
    );
    const again = await inStore(folder, pagesAgain(search));
    assert.deepEqual(
      again.map(({ address }) => address),
      [LIST],
    );
    const [row] = await inStore(folder, listLooks);
    assert.deepEqual([row?.read, row?.pages], [1, 1]);
  }));

void test("the next page of a list, shown by hand, is no list of its own, and another search is", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    await reads(folder, search, [1]);
    await reads(folder, search, [2], { address: `${LIST}&page=2` });
    const pagesNow = async () =>
      (await inStore(folder, pagesAgain(search))).map(({ address }) => address);
    assert.deepEqual(await pagesNow(), [LIST]);
    const others = [
      "https://jobs.example.com/search?q=atlas",
      `${LIST}&place=101282230`,
      "https://jobs.example.com/all",
    ];
    for (const [at, address] of others.entries())
      await reads(folder, search, [3 + at], { address });
    assert.deepEqual(await pagesNow(), [LIST, ...others]);
  }));

void test("a job is new until the person sees the list, and marked so until the next look", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    await reads(folder, search, [1, 2]);
    // Beside no job from before, a mark says nothing.
    assert.deepEqual([await waiting(folder), await freshIn(folder, search)], [2, []]);
    const sees = (at: number) => atTime(folder, NOW + at * MINUTE, seeList(search));
    assert.equal(await sees(1), true);
    assert.equal(await sees(2), false);
    assert.equal(await waiting(folder), 0);
    await reads(folder, search, [3], { at: 3 });
    // The person did not come in between, so both looks count.
    await reads(folder, search, [4], { at: 4 });
    assert.equal(await waiting(folder), 2);
    assert.deepEqual(await freshIn(folder, search), ["Editor 3", "Editor 4"]);
    await inStore(folder, sayNo(search, 4, true));
    assert.equal(await waiting(folder), 1);
    await sees(5);
    assert.deepEqual(await freshIn(folder, search), ["Editor 3", "Editor 4"]);
    await reads(folder, search, [], { at: 6 });
    assert.deepEqual(await freshIn(folder, search), []);
  }));

void test("a look again at several pages counts its new jobs together", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    const second = "https://orchard.example.com/jobs";
    await reads(folder, search, [1]);
    await reads(folder, search, [2], { address: second });
    await reads(folder, search, [1, 3, 4], { again: { at: 1, of: 2, begins: true } });
    await reads(folder, search, [2, 5], {
      address: second,
      again: { at: 2, of: 2, begins: false },
    });
    const { found, againAt, againOf } = await lookNow(folder, search);
    assert.deepEqual([found, againAt, againOf], [3, 2, 2]);
    // What comes after it is another step.
    await inStore(folder, beginJudge(search));
    assert.equal((await lookNow(folder, search)).againOf, null);
    await reads(folder, search, [6]);
    const after = await lookNow(folder, search);
    assert.deepEqual([after.found, after.againAt, after.againOf], [1, null, null]);
  }));

void test("a page says why it was not read, until it is", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    await reads(folder, search, [1]);
    const troubleNow = async () => (await lookNow(folder, search)).pages[0]?.trouble;
    await inStore(folder, noteTrouble(search, 1, "needsYes"));
    assert.equal(await troubleNow(), "needsYes");
    await reads(folder, search, [1]);
    assert.equal(await troubleNow(), null);
  }));
