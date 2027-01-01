// What a search keeps so its lists can be looked at again (ARCHITECTURE §6.6). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { sayNo } from "../src/job-standing.ts";
import {
  addLook,
  type AgainAt,
  beginJudge,
  beginRead,
  endLook,
  keepRead,
  listLooks,
  lookOf,
  type ReadJob,
} from "../src/job-looks.ts";
import { beforeOn, noneRead, noteTrouble, pagesAgain, seeList } from "../src/look-again.ts";
import { endRead, type ListGoesOn } from "../src/look-more.ts";
import { asksSignIn, dropPage, keepPages } from "../src/look-pages.ts";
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
  readonly again?: AgainAt;
  /** How the reading ends. */
  readonly ends?: ListGoesOn;
}

/** Reads a list with those jobs `at` minutes after noon, to its end. */
async function reads(
  folder: string,
  search: number,
  jobs: readonly number[],
  { address = LIST, at = 0, ends = "end", ...how }: Reading = {},
) {
  const now = NOW + at * MINUTE;
  const page = { jobs: jobs.map(jobAt), questions: [], total: null, unlinked: 0, leftOnPage: 0 };
  const from = { address, title: "Map jobs", profile: "work", ...how };
  await atTime(folder, now, beginRead(search, from));
  await atTime(folder, now, keepRead(search, { ...page, onPage: jobs.length }));
  await atTime(folder, now, endRead(search, ends));
  await atTime(folder, now, endLook(search, { stage: "done" }));
}
const lookNow = (folder: string, search: number) => inStore(folder, lookOf(search));
const freshIn = async (folder: string, search: number) =>
  (await lookNow(folder, search)).jobs.flatMap(({ title, fresh }) => (fresh ? [title] : []));
/** The person sees the list as the look that ended last left it. */
const sees = async (folder: string, search: number, at: number) => {
  const { endedAt } = await lookNow(folder, search);
  return atTime(folder, NOW + at * MINUTE, seeList(search, endedAt ?? ""));
};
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
    const first = ["Editor 1", "Editor 2"];
    assert.deepEqual([await waiting(folder), await freshIn(folder, search)], [2, first]);
    assert.equal(await sees(folder, search, 1), true);
    assert.equal(await sees(folder, search, 2), false);
    assert.equal(await waiting(folder), 0);
    await reads(folder, search, [3], { at: 3 });
    // The person did not come in between, so both looks count.
    await reads(folder, search, [4], { at: 4 });
    assert.equal(await waiting(folder), 2);
    assert.deepEqual(await freshIn(folder, search), ["Editor 3", "Editor 4"]);
    await inStore(folder, sayNo(search, 4, true));
    assert.equal(await waiting(folder), 1);
    await sees(folder, search, 5);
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
    const from = new Date(NOW).toISOString();
    await reads(folder, search, [1, 3, 4], { again: { at: 1, of: 2, from, begins: true } });
    await reads(folder, search, [2, 5], {
      address: second,
      again: { at: 2, of: 2, from, begins: false },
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

const pressedAt = (at: number) => new Date(NOW + at * MINUTE).toISOString();
const again = (at: number) => ({ at: 1, of: 1, from: pressedAt(at), begins: true });
const beforeNow = async (folder: string, search: number, row = 1) =>
  [...(await inStore(folder, beforeOn(search, row, pressedAt(60))))].map((address) =>
    address.split("/").at(-1),
  );

void test("for a list no look read to its end yet, only what the search had at the press is from before", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    await reads(folder, search, [1]);
    // One read before anyone noted when.
    const second = { address: "https://orchard.example.com/jobs", title: "Orchard", why: "" };
    await inStore(folder, keepPages(search, [second]));
    await reads(folder, search, [2], { at: 2, ends: "seen", again: again(1) });
    assert.deepEqual(
      [...(await inStore(folder, beforeOn(search, 2, pressedAt(1))))],
      [jobAt(1).address],
    );
  }));

void test("jobs of a look again that stopped early are not from before to the next one", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    // The first reading is what the person starts from, however it ended.
    await reads(folder, search, [1, 2], { ends: "more" });
    await reads(folder, search, [3, 4], { at: 2, ends: "more", again: again(2) });
    assert.deepEqual(await beforeNow(folder, search), ["1", "2"]);
    await reads(folder, search, [5], { at: 4, ends: "taken", again: again(4) });
    assert.deepEqual(await beforeNow(folder, search), ["1", "2"]);
    await reads(folder, search, [6], { at: 6, ends: "seen", again: again(6) });
    assert.deepEqual(await beforeNow(folder, search), ["1", "2", "3", "4", "5", "6"]);
  }));

void test("a look says which pages it came to, how each ended and which it could not read", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    const second = "https://orchard.example.com/jobs";
    await reads(folder, search, [1]);
    await reads(folder, search, [2], { address: second });
    const stands = async () =>
      (await lookNow(folder, search)).pages.map(({ inLook, goesOn, ...page }) => [
        inLook,
        goesOn,
        page.trouble,
        page.signIn,
      ]);
    // A trouble of an earlier look is none of the next one's.
    await atTime(folder, NOW + MINUTE, noteTrouble(search, 2, "notOpened"));
    const both = { at: 1, of: 2, from: pressedAt(2), begins: true };
    await reads(folder, search, [1, 3], { at: 3, ends: "seen", again: both });
    assert.deepEqual(await stands(), [
      [true, "seen", null, false],
      [false, "end", "notOpened", false],
    ]);
    // One mark takes the place of the other.
    await atTime(folder, NOW + 4 * MINUTE, asksSignIn(search, 2));
    assert.deepEqual((await stands())[1], [true, "end", null, true]);
    await atTime(folder, NOW + 5 * MINUTE, noteTrouble(search, 2, "needsYes"));
    assert.deepEqual((await stands())[1], [true, "end", "needsYes", false]);
    const missed = async () => (await inStore(folder, listLooks))[0]?.missed;
    assert.equal(await missed(), 1);
    // The person can do nothing about a site their organisation keeps the agent off.
    await atTime(folder, NOW + 5 * MINUTE, noteTrouble(search, 2, "keptOff"));
    assert.equal(await missed(), 0);
    await atTime(folder, NOW + 5 * MINUTE, noteTrouble(search, 2, "needsYes"));
    // Reading that page alone goes on with the same look, so its new jobs stay marked.
    const alone = { ...both, at: 2, begins: false };
    await sees(folder, search, 6);
    await reads(folder, search, [4], { address: second, at: 7, ends: "seen", again: alone });
    assert.deepEqual(await freshIn(folder, search), [
      "Editor 1",
      "Editor 2",
      "Editor 3",
      "Editor 4",
    ]);
  }));

void test("a look that could read no page ended, and says so of each", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    await reads(folder, search, [1]);
    await atTime(folder, NOW + 2 * MINUTE, noteTrouble(search, 1, "notOpened"));
    await atTime(folder, NOW + 2 * MINUTE, noneRead(search, { from: pressedAt(1), of: 1 }));
    const { stage, found, againOf, pages, jobs } = await lookNow(folder, search);
    assert.deepEqual([stage, found, againOf, pages[0]?.inLook], ["done", 0, 1, true]);
    assert.equal(jobs.length, 1);
  }));

void test("a list is not seen while a look at it is at work", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    await reads(folder, search, [1]);
    const from = { address: LIST, title: "Map jobs", profile: "work" };
    const { endedAt } = await lookNow(folder, search);
    assert.ok(endedAt);
    await atTime(folder, NOW + MINUTE, beginRead(search, from));
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, seeList(search, endedAt)), false);
    assert.equal(await waiting(folder), 1);
  }));

void test("jobs of a look that ended while the person saw the one before it still wait for them", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    await reads(folder, search, [1]);
    const { endedAt } = await lookNow(folder, search);
    await reads(folder, search, [2], { at: 1 });
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, seeList(search, endedAt ?? "")), false);
    assert.equal(await waiting(folder), 2);
  }));

void test("a page taken off a search leaves the jobs it gave", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    await reads(folder, search, [1]);
    await inStore(folder, dropPage(search, 1));
    const { pages, jobs } = await lookNow(folder, search);
    assert.deepEqual([pages.length, jobs.length], [0, 1]);
  }));

void test("retrying a missed page after removing another stays within the page count", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    const address = "https://orchard.example.com/jobs";
    await reads(folder, search, [1]);
    await reads(folder, search, [2], { address });
    const both = { of: 2, from: pressedAt(1) };
    await reads(folder, search, [1], { at: 1, again: { ...both, at: 1, begins: true } });
    await inStore(
      folder,
      beginRead(search, {
        address,
        title: "Maps",
        profile: "work",
        again: { ...both, at: 2, begins: false },
      }),
    );
    await inStore(folder, asksSignIn(search, 2));
    await inStore(folder, endLook(search, { stage: "done" }));
    await inStore(folder, dropPage(search, 1));
    const { againAt, againOf } = await lookNow(folder, search);
    assert.ok(againAt && againOf);
    const retry = { ...both, at: againAt, of: againOf, begins: false };
    await reads(folder, search, [2], { address, at: 3, again: retry });
    const after = await lookNow(folder, search);
    assert.deepEqual([after.againAt, after.againOf], [1, 1]);
  }));

void test("a page taken off after a look again is none of the pages that look had", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, addLook("Maps", ["Maps"]));
    const second = "https://orchard.example.com/jobs";
    const unread = { address: "https://saffron.example.com/jobs", title: "Saffron", why: "" };
    await reads(folder, search, [1]);
    await reads(folder, search, [2], { address: second });
    await inStore(folder, keepPages(search, [unread]));
    const both = { of: 2, from: pressedAt(1) };
    await reads(folder, search, [1], { at: 1, again: { ...both, at: 1, begins: true } });
    await reads(folder, search, [2], {
      address: second,
      at: 1,
      again: { ...both, at: 2, begins: false },
    });
    const countNow = async () => (await lookNow(folder, search)).againOf;
    // The look had none that nobody read.
    await inStore(folder, dropPage(search, 3));
    assert.equal(await countNow(), 2);
    await inStore(folder, dropPage(search, 2));
    assert.equal(await countNow(), 1);
  }));
