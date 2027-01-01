// The pages a web search listed for a look, and what became of each (ARCHITECTURE §6.6). Made-up
// data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addLook,
  beginJudge,
  beginRead,
  endLook,
  keepJudged,
  keepRead,
  listLooks,
  lookOf,
  type ReadJob,
  setWish,
  stopLeftLooks,
  toJudge,
} from "../src/job-looks.ts";
import { asksSignIn, beginSearch, changeWishes, keepPages, PAGES_MAX } from "../src/look-pages.ts";
import { removeSearch, SearchNotFound } from "../src/searches.ts";
import { atTime, failure, inStore, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const PROFILE = { profile: "work" };
const page = (name: string) => ({
  address: `https://${name}.example.com/jobs`,
  title: `Jobs at ${name}`,
  why: `${name} hires in Berlin`,
});
const JOB: ReadJob = {
  address: "https://kestrel.example.com/jobs/1",
  title: "Map editor",
  company: "",
  place: "",
  pay: "",
  words: "Map editor",
  wishes: {},
  facts: [],
};
const read = (jobs: readonly ReadJob[]) => ({
  jobs,
  questions: [],
  total: null,
  unlinked: 0,
  onPage: jobs.length,
  leftOnPage: 0,
});
const at = new Date(NOW).toISOString();

async function searched(folder: string, names: readonly string[]) {
  const search = await inStore(folder, addLook("Maps", ["Maps", "Berlin"]));
  await atTime(folder, NOW, beginSearch(search));
  await inStore(folder, keepPages(search, names.map(page)));
  await inStore(folder, endLook(search, { stage: "done" }));
  return search;
}
const pagesNow = async (folder: string, search: number) =>
  (await inStore(folder, lookOf(search))).pages.map(({ id: _id, ...rest }) => rest);
const unread = {
  readAt: null,
  jobs: null,
  last: false,
  signIn: false,
  own: false,
  trouble: null,
  profile: null,
  ledTo: null,
  goesOn: null,
  inLook: false,
};

/** The page as it stands once it was read, wherever its site led. */
const readNow = (of: ReturnType<typeof page>, jobs: number, ledTo: string) => {
  const stands = { ...of, ...unread, readAt: at, jobs, last: true };
  return { ...stands, profile: "work", ledTo };
};

void test("a search keeps its pages in their order, six at most, and none is read yet", () =>
  inFolder(async (folder) => {
    const names = ["a", "b", "c", "d", "e", "f", "g"];
    const search = await searched(folder, names);
    const look = await inStore(folder, lookOf(search));
    // No page was looked at yet. The web was searched.
    const times = [look.lookedAt, look.searchedAt];
    assert.deepEqual([look.stage, look.searched, ...times], ["done", true, null, at]);
    assert.equal(PAGES_MAX, 6);
    assert.deepEqual(
      await pagesNow(folder, search),
      names.slice(0, 6).map((name) => ({ ...page(name), ...unread })),
    );
    assert.equal((await inStore(folder, listLooks))[0]?.pages, 6);
  }));

void test("a page read says how many jobs it gave, under its own title, wherever it led", () =>
  inFolder(async (folder) => {
    const search = await searched(folder, ["kestrel", "orchard"]);
    const [first] = (await inStore(folder, lookOf(search))).pages;
    assert.ok(first);
    // The site led to an address of its own.
    const moved = {
      ...PROFILE,
      address: "https://jobs.kestrel.example.com/all",
      title: "Openings",
    };
    await atTime(folder, NOW, beginRead(search, { ...moved, row: first.id }));
    assert.equal((await inStore(folder, lookOf(search))).searched, false);
    await atTime(folder, NOW, keepRead(search, read([JOB])));
    assert.deepEqual(await pagesNow(folder, search), [
      { ...page("orchard"), ...unread },
      { ...readNow(page("kestrel"), 1, moved.address), title: "Openings" },
    ]);
    // The pages to look at come first, and they alone count as waiting.
    assert.equal((await inStore(folder, listLooks))[0]?.pages, 1);
    // The person opened the other one by themselves, with the marks of a link they followed.
    const own = { ...PROFILE, address: `${page("orchard").address}?utm_source=search`, title: " " };
    await atTime(folder, NOW, beginRead(search, own));
    await atTime(folder, NOW, keepRead(search, read([])));
    const second = (await pagesNow(folder, search))[1];
    assert.deepEqual(second, readNow(page("orchard"), 0, own.address));
  }));

void test("a page that is on no list changes none of them, and is kept as the person's own", () =>
  inFolder(async (folder) => {
    const search = await searched(folder, ["kestrel"]);
    const other = {
      ...PROFILE,
      address: "https://elsewhere.example.com/",
      title: "Elsewhere",
      row: 999,
    };
    await inStore(folder, beginRead(search, other));
    await atTime(folder, NOW, keepRead(search, read([JOB])));
    const { address, title } = other;
    assert.deepEqual(await pagesNow(folder, search), [
      { ...page("kestrel"), ...unread },
      { ...readNow({ address, title, why: "" }, 1, address), own: true },
    ]);
  }));

void test("a new search puts its pages in place of those nobody read", () =>
  inFolder(async (folder) => {
    const search = await searched(folder, ["kestrel", "orchard"]);
    await inStore(folder, beginRead(search, { ...PROFILE, ...page("kestrel") }));
    await inStore(folder, keepRead(search, read([JOB])));
    await inStore(folder, beginSearch(search));
    await inStore(folder, keepPages(search, [page("saffron"), page("kestrel")]));
    assert.deepEqual(
      (await pagesNow(folder, search)).map(({ title, jobs, last }) => [title, jobs, last]),
      [
        ["Jobs at saffron", null, false],
        // It is still the page the list was read from.
        ["Jobs at kestrel", 1, true],
      ],
    );
  }));

void test("a search tells how many of its pages are new, and one the person has already is not", () =>
  inFolder(async (folder) => {
    const search = await searched(folder, ["kestrel", "orchard"]);
    const found = async () => (await inStore(folder, lookOf(search))).found;
    assert.equal(await found(), 2);
    await inStore(folder, beginRead(search, { ...PROFILE, ...page("kestrel") }));
    await inStore(folder, keepRead(search, read([JOB])));
    await inStore(folder, beginSearch(search));
    assert.equal(await found(), 0);
    const pages = ["kestrel", "orchard", "saffron"].map(page);
    assert.equal(await inStore(folder, keepPages(search, pages)), 1);
    assert.equal(await found(), 1);
    assert.equal(await inStore(folder, keepPages(search, pages)), 0);
    // With none that is new, those from before stay, as the page says.
    const titles = async () => (await pagesNow(folder, search)).map(({ title }) => title);
    const all = await titles();
    assert.equal(all.length, 3);
    assert.equal(await inStore(folder, keepPages(search, [page("kestrel")])), 0);
    assert.deepEqual(await titles(), all);
  }));

void test("a page that asked to sign in stays the same one as it is found again, and the rest take the new order", () =>
  inFolder(async (folder) => {
    const search = await searched(folder, ["orchard", "kestrel"]);
    const first = (await inStore(folder, lookOf(search))).pages[1];
    assert.ok(first);
    await inStore(folder, asksSignIn(search, first.id));
    const again = { ...page("kestrel"), title: "Kestrel, all jobs", why: "It has more now" };
    const listed = [page("saffron"), page("orchard"), again];
    assert.equal(await inStore(folder, keepPages(search, listed)), 1);
    const { pages } = await inStore(folder, lookOf(search));
    assert.deepEqual(pages[0], { ...first, title: again.title, why: again.why, signIn: true });
    assert.deepEqual(
      pages.map(({ title }) => title),
      // The best match comes before one found before it. The tab of the sign-in knows its row.
      ["Kestrel, all jobs", "Jobs at saffron", "Jobs at orchard"],
    );
  }));

void test("a search with nothing to look for begins nothing, and takes no page away", () =>
  inFolder(async (folder) => {
    const search = await searched(folder, ["kestrel"]);
    for (const wish of ["Maps", "Berlin"]) await inStore(folder, setWish(search, wish, false));
    const before = await inStore(folder, lookOf(search));
    assert.deepEqual(await inStore(folder, beginSearch(search)), []);
    assert.deepEqual(await inStore(folder, lookOf(search)), before);
  }));

void test("a comparison after a web search counts no page of it as a new job", () =>
  inFolder(async (folder) => {
    const search = await judgedSearch(folder);
    await inStore(folder, beginSearch(search));
    await inStore(folder, keepPages(search, [page("saffron")]));
    await inStore(folder, beginJudge(search));
    assert.equal((await inStore(folder, lookOf(search))).found, 0);
  }));

void test("a page that asks to sign in says so until it is read", () =>
  inFolder(async (folder) => {
    const search = await searched(folder, ["kestrel", "orchard"]);
    const [first] = (await inStore(folder, lookOf(search))).pages;
    assert.ok(first);
    assert.equal(await inStore(folder, asksSignIn(search, first.id)), first.address);
    const signIns = async () => (await pagesNow(folder, search)).map(({ signIn }) => signIn);
    assert.deepEqual(await signIns(), [true, false]);
    await inStore(folder, beginRead(search, { ...PROFILE, ...page("kestrel"), row: first.id }));
    await inStore(folder, keepRead(search, read([JOB])));
    assert.deepEqual(await signIns(), [false, false]);
    assert.equal(await inStore(folder, asksSignIn(search, 999)), undefined);
  }));

void test("a page a sign-in led to counts for the one that asked, unless it is listed itself", () =>
  inFolder(async (folder) => {
    const reads = async (search: number, address: string, after: number) => {
      await inStore(folder, beginRead(search, { ...PROFILE, address, title: "", after }));
      await inStore(folder, keepRead(search, read([JOB])));
      const { pages } = await inStore(folder, lookOf(search));
      return pages.find(({ last }) => last)?.title;
    };
    const search = await searched(folder, ["kestrel", "orchard"]);
    const first = (await inStore(folder, lookOf(search))).pages[0]?.id ?? 0;
    const LED = "https://kestrel.example.com/all";
    // It is a page of the person's own then, whose address stands for the title it has not.
    assert.equal(await reads(search, LED, first), LED, "it asked for no password");
    await inStore(folder, asksSignIn(search, first));
    assert.equal(await reads(search, page("orchard").address, first), "Jobs at orchard");
    assert.equal(await reads(search, LED, first), "Jobs at kestrel");
    // It was read, so the next page in that tab is another one.
    assert.equal(await reads(search, LED, first), LED);
  }));

void test("a search that failed or that the app's end cut short is known as a search", () =>
  inFolder(async (folder) => {
    const search = await searched(folder, []);
    await inStore(folder, endLook(search, { stage: "searching" }));
    await inStore(folder, stopLeftLooks);
    const cut = await inStore(folder, lookOf(search));
    assert.deepEqual([cut.stage, cut.searched], ["stopped", true]);
    await inStore(folder, beginSearch(search));
    await inStore(folder, endLook(search, { stage: "failed", problem: "usageLimit" }));
    const failed = await inStore(folder, lookOf(search));
    assert.deepEqual([failed.stage, failed.searched], ["failed", true]);
    // What comes of a comparison after it is told as a comparison.
    await inStore(folder, beginJudge(search));
    await inStore(folder, endLook(search, { stage: "failed", problem: "usageLimit" }));
    assert.equal((await inStore(folder, lookOf(search))).searched, false);
  }));

void test("new words take the place of the old, and what was taken off stays off", () =>
  inFolder(async (folder) => {
    const search = await searched(folder, []);
    await inStore(folder, setWish(search, "Berlin", false));
    await inStore(folder, changeWishes(search, ["خرائط", "خرائط", "Remote"]));
    assert.deepEqual((await inStore(folder, lookOf(search))).wishes, [
      { text: "خرائط", on: true },
      { text: "Remote", on: true },
      { text: "Berlin", on: false },
    ]);
    await inStore(folder, changeWishes(search, ["Berlin"]));
    assert.deepEqual((await inStore(folder, lookOf(search))).wishes, [
      { text: "Berlin", on: true },
    ]);
  }));

/** A search that read a page, whose one job was judged with a CV's id. */
async function judgedSearch(folder: string) {
  const search = await searched(folder, ["kestrel", "orchard"]);
  await inStore(folder, beginRead(search, { ...PROFILE, ...page("kestrel") }));
  await inStore(folder, keepRead(search, read([JOB])));
  const [job] = (await inStore(folder, lookOf(search))).jobs;
  assert.ok(job);
  const fits = { text: "You draw maps", quote: "Map editor" };
  const judged = { verdict: "good", fits, gap: null, cv: 1 } as const;
  await inStore(folder, keepJudged(search, new Map([[job.id, judged]])));
  await inStore(folder, endLook(search, { stage: "done" }));
  return search;
}
const verdictsOf = async (folder: string, search: number) =>
  (await inStore(folder, lookOf(search))).jobs.map(({ verdict, fits }) => [verdict, fits?.text]);

void test("new words take back what was said of each job, and the same words do not", () =>
  inFolder(async (folder) => {
    const search = await judgedSearch(folder);
    await inStore(folder, changeWishes(search, ["Maps", "Berlin"]));
    assert.deepEqual(await verdictsOf(folder, search), [["good", "You draw maps"]]);
    await inStore(folder, changeWishes(search, ["Maps", "Oslo"]));
    assert.deepEqual(await verdictsOf(folder, search), [[null, undefined]]);
    assert.equal((await inStore(folder, toJudge(search))).length, 1);
  }));

void test("a list holds twelve wishes at most, and those taken off go first", () =>
  inFolder(async (folder) => {
    const search = await searched(folder, []);
    await inStore(folder, setWish(search, "Berlin", false));
    const words = Array.from({ length: 12 }, (_none, each) => `Wish ${String(each)}`);
    await inStore(folder, changeWishes(search, words));
    const all = (await inStore(folder, lookOf(search))).wishes;
    assert.deepEqual(
      all,
      words.map((text) => ({ text, on: true })),
    );
    await inStore(folder, setWish(search, "Wish 0", false));
    await inStore(folder, changeWishes(search, words.slice(1)));
    assert.equal((await inStore(folder, lookOf(search))).wishes.length, 12);
  }));

void test("pages found with other words go as a new search begins, and one that was read stays", () =>
  inFolder(async (folder) => {
    const titles = async (search: number) =>
      (await inStore(folder, lookOf(search))).pages.map(({ title }) => title);
    const search = await judgedSearch(folder);
    // The same words once more, which find nothing, leave them.
    await inStore(folder, beginSearch(search));
    assert.deepEqual(await titles(search), ["Jobs at orchard", "Jobs at kestrel"]);
    await inStore(folder, setWish(search, "Berlin", false));
    assert.equal((await inStore(folder, lookOf(search))).otherWords, true);
    await inStore(folder, beginSearch(search));
    assert.deepEqual(await titles(search), ["Jobs at kestrel"]);
    assert.equal((await inStore(folder, lookOf(search))).otherWords, false);
  }));

void test("removing the job search removes its pages", () =>
  inFolder(async (folder) => {
    const search = await searched(folder, ["kestrel"]);
    await inStore(folder, removeSearch(search));
    assert.deepEqual(await inStore(folder, listLooks), []);
    // A web search that ends after that keeps nothing.
    const late = await failure(folder, keepPages(search, [page("orchard")]));
    assert.ok(late instanceof SearchNotFound);
  }));
