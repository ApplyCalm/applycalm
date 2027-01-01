// The list that takes the new jobs of followed employers, and the one standing a job has in it and on
// the employers' page (ARCHITECTURE §6.4 and §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { followEmployer, type FoundJob, keepJobs, newPostings } from "../src/followed-employers.ts";
import {
  beginFollowed,
  countMore,
  ensureFollowedLook,
  followedLook,
  keepFacts,
} from "../src/followed-looks.ts";
import { sayNo } from "../src/job-standing.ts";
import {
  addLook,
  beginRead,
  endLook,
  keepJudged,
  listLooks,
  lookOf,
  type ReadJob,
  setFilter,
} from "../src/job-looks.ts";
import { seeList } from "../src/look-again.ts";
import { removeSearch } from "../src/searches.ts";
import { atTime, inStore, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const HOUR = 60 * 60 * 1000;
const KESTREL = {
  system: "lever",
  board: "kestrel-maps",
  name: "Kestrel Maps",
  words: "",
} as const;
const EDITOR: FoundJob = { job: "k-1", title: "Map Editor", place: "Berlin", words: "Draw maps." };
const OFFICE: FoundJob = { job: "k-2", title: "Office Manager", place: "Vienna" };

/** An employer whose list was read before, and then held those `jobs` too. */
async function followed(folder: string, jobs: readonly FoundJob[], words = "") {
  const { id } = await atTime(folder, NOW, followEmployer({ ...KESTREL, words }));
  await atTime(folder, NOW, keepJobs(id, [{ ...OFFICE, job: "k-0", words: "Known before." }]));
  await atTime(folder, NOW + HOUR, keepJobs(id, jobs));
  return id;
}
const jobOf = ({ job, title, place, words = "" }: FoundJob): ReadJob => ({
  address: `https://jobs.lever.co/kestrel-maps/${job}`,
  title,
  company: "Kestrel Maps",
  place,
  pay: "",
  words: [title, "Kestrel Maps", place, words].join("\n"),
  wishes: {},
  facts: [],
});

void test("a new job keeps what its list says of it, and one from before the follow does not", () =>
  inFolder(async (folder) => {
    const employer = await followed(folder, [EDITOR, OFFICE], "map");
    const whose = { employer, system: "lever", board: "kestrel-maps", name: "Kestrel Maps" };
    const foundAt = new Date(NOW + HOUR).toISOString();
    const editor = { ...whose, id: 2, limit: "map", foundAt, ...EDITOR };
    // The words the person limits the employer by leave the other one out.
    assert.deepEqual(await inStore(folder, newPostings), [editor]);
    await atTime(folder, NOW + 2 * HOUR, keepJobs(employer, [{ ...EDITOR, words: "Draw more." }]));
    assert.deepEqual(await inStore(folder, newPostings), [{ ...editor, words: "Draw more." }]);
    await atTime(folder, NOW + 3 * HOUR, keepJobs(employer, []));
    assert.deepEqual(await inStore(folder, newPostings), []);
  }));

void test("one list takes the jobs of every followed employer, and a removed one makes way for the next", () =>
  inFolder(async (folder) => {
    await inStore(folder, addLook("Maps", ["Berlin"]));
    assert.equal(await inStore(folder, followedLook), undefined);
    const search = await inStore(folder, ensureFollowedLook("Followed", ["Berlin"]));
    assert.equal(await inStore(folder, ensureFollowedLook("Another", [])), search);
    const look = await inStore(folder, lookOf(search));
    assert.deepEqual(
      [look.name, look.follows, look.wishes],
      ["Followed", true, [{ text: "Berlin", on: true }]],
    );
    const flags = (await inStore(folder, listLooks)).map(({ name, follows }) => ({
      name,
      follows,
    }));
    assert.deepEqual(
      flags.toSorted((one, other) => one.name.localeCompare(other.name)),
      [
        { name: "Followed", follows: true },
        { name: "Maps", follows: false },
      ],
    );
    await inStore(folder, removeSearch(search));
    assert.equal(await inStore(folder, followedLook), undefined);
    const next = await inStore(folder, ensureFollowedLook("Followed", []));
    assert.equal((await inStore(folder, lookOf(next))).follows, true);
  }));

void test("the jobs stand in the list at once, and only those since the person saw it are new", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, ensureFollowedLook("Followed", []));
    assert.equal(await atTime(folder, NOW, beginFollowed(search, [jobOf(EDITOR)])), 1);
    const begun = await inStore(folder, lookOf(search));
    assert.deepEqual([begun.stage, begun.found, begun.compared], ["judging", 1, null]);
    assert.equal(begun.lookedAt, new Date(NOW).toISOString());
    await atTime(folder, NOW + 1, endLook(search, { stage: "done" }));
    await atTime(folder, NOW + 2, seeList(search, new Date(NOW + 1).toISOString()));
    const both = [EDITOR, OFFICE].map(jobOf);
    assert.equal(await atTime(folder, NOW + HOUR, beginFollowed(search, both)), 1);
    const { jobs, found } = await inStore(folder, lookOf(search));
    assert.equal(found, 1);
    assert.deepEqual(
      jobs.map(({ title, fresh }) => [title, fresh]),
      [
        ["Map Editor", false],
        ["Office Manager", true],
      ],
    );
  }));

void test("what stood of the page read last says nothing of the followed jobs", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, ensureFollowedLook("Followed", []));
    const page = { address: "https://jobs.example.com/list", title: "Jobs", profile: "work" };
    const again = { at: 1, of: 1, from: new Date(NOW).toISOString(), begins: true };
    await atTime(folder, NOW, beginRead(search, { ...page, again }));
    await inStore(folder, beginFollowed(search, [jobOf(EDITOR)]));
    const look = await inStore(folder, lookOf(search));
    assert.deepEqual(
      [look.pageUrl, look.againOf, look.goesOn, look.total, look.leftOnPage],
      [page.address, null, null, null, 0],
    );
    await inStore(folder, countMore(search, 2));
    assert.equal((await inStore(folder, lookOf(search))).found, 3);
  }));

void test("facts join the jobs they are of, and no question is asked twice or past the most", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, ensureFollowedLook("Followed", ["Berlin"]));
    const editor = jobOf(EDITOR);
    await inStore(folder, beginFollowed(search, [editor]));
    const [row] = (await inStore(folder, lookOf(search))).jobs;
    assert.ok(row !== undefined);
    const verdict = { verdict: "good", fits: null, gap: null, cv: null } as const;
    await inStore(folder, keepJudged(search, new Map([[row.id, verdict]])));
    await inStore(folder, setFilter(search, { label: "German", keep: "out" }));
    const fact = { label: "Remote", kind: "is", quote: "Draw maps." } as const;
    const { address } = editor;
    const jobs = [
      { address, pay: "€60,000", wishes: { Berlin: "yes" as const }, facts: [fact] },
      { address: "https://jobs.lever.co/kestrel-maps/none", pay: "", wishes: {}, facts: [] },
    ];
    const questions = ["German", "Remote", "Remote", "Agency", "Nights"];
    assert.equal(await inStore(folder, keepFacts(search, { jobs, questions, most: 2 })), 2);
    const { jobs: now, filters } = await inStore(folder, lookOf(search));
    assert.deepEqual(
      now.map(({ pay, wishes, facts, verdict: said }) => [pay, wishes, facts, said]),
      [["€60,000", { Berlin: "yes" }, [fact], "good"]],
    );
    assert.deepEqual(filters, [
      { label: "German", keep: "out" },
      { label: "Remote", keep: "ask" },
      { label: "Agency", keep: "ask" },
    ]);
  }));

void test("a followed job and the same one of a job site are one row, whose no holds for both", () =>
  inFolder(async (folder) => {
    const search = await inStore(folder, ensureFollowedLook("Followed", []));
    const { words: _none, ...board } = jobOf(EDITOR);
    const onSite = {
      ...board,
      address: "https://board.example.com/77",
      company: "Kestrelmaps GmbH",
      place: "Berlin, Germany",
      words: "Map Editor",
    };
    await inStore(folder, beginFollowed(search, [onSite]));
    assert.equal(await inStore(folder, beginFollowed(search, [jobOf(EDITOR)])), 0);
    const rows = async () => (await inStore(folder, lookOf(search))).jobs;
    const [row] = await rows();
    assert.ok(row !== undefined);
    assert.deepEqual(
      [row.address, row.places.map(({ address }) => address)],
      [onSite.address, [board.address]],
    );
    await inStore(folder, sayNo(search, row.id, true));
    assert.equal(await inStore(folder, beginFollowed(search, [jobOf(EDITOR)])), 0);
    assert.deepEqual(
      (await rows()).map(({ no }) => no),
      [true],
    );
  }));
