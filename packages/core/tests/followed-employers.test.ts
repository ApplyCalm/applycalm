// The employers a person follows and the new jobs of each (ARCHITECTURE §6.4). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changeWords,
  dismissJob,
  type Employer,
  EmployerNotFound,
  employersDue,
  followEmployer,
  type FoundJob,
  keepJobs,
  keepProblem,
  listEmployers,
  nextRead,
  putJobBack,
  stopFollowing,
  takeJob,
} from "../src/followed-employers.ts";
import { atTime, failure, inStore, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ORCHARD: Employer = {
  system: "greenhouse",
  board: "orchardlane",
  name: "Orchard Lane",
  words: "",
};
const MILLPOND: Employer = { system: "lever", board: "millpond", name: "ميل بوند", words: "" };
const PLANNER: FoundJob = { job: "101", title: "Garden Planner", place: "Leeds" };
const KEEPER: FoundJob = { job: "102", title: "Orchard Keeper", place: "York" };
const EDITOR: FoundJob = { job: "103", title: "Map Editor, Gardens", place: "Remote, UK" };

const due = async (folder: string, at: number) =>
  (await atTime(folder, at, employersDue)).map(({ board }) => board);
const titles = async (folder: string) =>
  (await inStore(folder, listEmployers)).flatMap(({ jobs }) => jobs.map(({ title }) => title));

/** An employer whose list was read once and held only the planner. */
async function readOnce(folder: string, employer: Employer = ORCHARD) {
  const id = await atTime(folder, NOW, followEmployer(employer));
  await atTime(folder, NOW, keepJobs(id, [PLANNER]));
  return id;
}

void test("an employer is followed once, whoever asks twice, and is due at once", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, followEmployer(ORCHARD));
    const again = { ...ORCHARD, board: "OrchardLane", name: "Another name", words: "planner" };
    assert.equal(await atTime(folder, NOW + HOUR, followEmployer(again)), id);
    assert.equal(await atTime(folder, NOW + HOUR, followEmployer(ORCHARD)), id);
    await atTime(folder, NOW, followEmployer(MILLPOND));
    assert.deepEqual(await due(folder, NOW), ["orchardlane", "millpond"]);
    // The page shows the employer followed last first, so the person sees that it was added.
    const [last, first] = await inStore(folder, listEmployers);
    assert.equal(last?.board, "millpond");
    assert.deepEqual(first, {
      ...ORCHARD,
      words: "planner",
      id,
      dueAt: new Date(NOW).toISOString(),
      readAt: null,
      failed: 0,
      problem: null,
      jobs: [],
      left: 0,
    });
  }));

void test("the jobs of the first read are not new, and those of a later one are, newest first", () =>
  inFolder(async (folder) => {
    const id = await readOnce(folder);
    assert.deepEqual(await titles(folder), []);
    await atTime(folder, NOW + DAY, keepJobs(id, [PLANNER, KEEPER]));
    await atTime(folder, NOW + 2 * DAY, keepJobs(id, [PLANNER, KEEPER, EDITOR]));
    assert.deepEqual(await titles(folder), ["Map Editor, Gardens", "Orchard Keeper"]);
    const [employer] = await inStore(folder, listEmployers);
    assert.equal(employer?.readAt, new Date(NOW + 2 * DAY).toISOString());
    assert.equal(employer?.jobs[1]?.foundAt, new Date(NOW + DAY).toISOString());
  }));

void test("a first read that finds nothing still makes every later job new", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, followEmployer(ORCHARD));
    await atTime(folder, NOW, keepJobs(id, []));
    await atTime(folder, NOW + DAY, keepJobs(id, [KEEPER]));
    assert.deepEqual(await titles(folder), ["Orchard Keeper"]);
  }));

void test("a job the employer took down leaves the list, and is not new again when it returns", () =>
  inFolder(async (folder) => {
    const id = await readOnce(folder);
    await atTime(folder, NOW + DAY, keepJobs(id, [PLANNER, KEEPER]));
    const keeper = (await inStore(folder, listEmployers))[0]?.jobs[0];
    await atTime(folder, NOW + 2 * DAY, keepJobs(id, []));
    assert.deepEqual(await titles(folder), []);
    assert.equal(await inStore(folder, takeJob(keeper?.id ?? 0)), undefined);
    // The new one is still new, under its new title, and the old one is still old.
    await atTime(folder, NOW + 3 * DAY, keepJobs(id, [PLANNER, { ...KEEPER, title: "Keeper" }]));
    assert.deepEqual(await titles(folder), ["Keeper"]);
  }));

void test("a list is due a day after it was read, and never sooner", () =>
  inFolder(async (folder) => {
    await readOnce(folder);
    assert.deepEqual(await due(folder, NOW + DAY - 1), []);
    assert.deepEqual(await due(folder, NOW + DAY), ["orchardlane"]);
  }));

void test("a miss waits longer each time, keeps the jobs, and a read ends it", () =>
  inFolder(async (folder) => {
    const id = await readOnce(folder);
    await atTime(folder, NOW + DAY, keepJobs(id, [PLANNER, KEEPER]));
    const at = NOW + 2 * DAY;
    await atTime(folder, at, keepProblem(id, "refused"));
    assert.deepEqual(await due(folder, at + 2 * DAY - 1), []);
    assert.deepEqual(await due(folder, at + 2 * DAY), ["orchardlane"]);
    const [missed] = await inStore(folder, listEmployers);
    assert.equal(missed?.problem, "refused");
    assert.equal(missed?.failed, 1);
    assert.deepEqual(await titles(folder), ["Orchard Keeper"]);
    await atTime(folder, at + 2 * DAY, keepProblem(id, "refused"));
    assert.deepEqual(await due(folder, at + 6 * DAY - 1), []);
    await atTime(folder, at + 6 * DAY, keepJobs(id, [PLANNER, KEEPER]));
    const [read] = await inStore(folder, listEmployers);
    assert.deepEqual([read?.problem, read?.failed], [null, 0]);
  }));

const hours = (problem: Parameters<typeof nextRead>[1], failed: number) =>
  (nextRead(NOW, problem, failed) - NOW) / HOUR;

void test("no answer is tried again in hours, a refusal in days, and none waits past a week", () => {
  assert.deepEqual(
    [1, 2, 3, 6, 40].map((failed) => hours("noAnswer", failed)),
    [6, 12, 24, 168, 168],
  );
  assert.deepEqual(
    [1, 2, 3, 40].map((failed) => hours("refused", failed)),
    [48, 96, 168, 168],
  );
});

void test("the words the person chose limit the new jobs, and say how many they leave out", () =>
  inFolder(async (folder) => {
    const id = await readOnce(folder, { ...ORCHARD, words: "keeper" });
    await atTime(folder, NOW + DAY, keepJobs(id, [KEEPER, EDITOR]));
    assert.deepEqual(await titles(folder), ["Orchard Keeper"]);
    assert.equal((await inStore(folder, listEmployers))[0]?.left, 1);
    await inStore(folder, changeWords(id, "editor remote"));
    assert.deepEqual(await titles(folder), ["Map Editor, Gardens"]);
    await inStore(folder, changeWords(id, ""));
    assert.equal((await titles(folder)).length, 2);
    assert.ok((await failure(folder, changeWords(99, "x"))) instanceof EmployerNotFound);
  }));

void test("a dismissed job and one that started an application never come back", () =>
  inFolder(async (folder) => {
    const id = await readOnce(folder);
    const all = [PLANNER, KEEPER, EDITOR];
    await atTime(folder, NOW + DAY, keepJobs(id, all));
    const [editor, keeper] = (await inStore(folder, listEmployers))[0]?.jobs ?? [];
    assert.ok(editor !== undefined && keeper !== undefined);
    await inStore(folder, dismissJob(keeper.id));
    assert.deepEqual(await inStore(folder, takeJob(editor.id)), {
      system: "greenhouse",
      board: "orchardlane",
      job: "103",
      title: "Map Editor, Gardens",
    });
    // A second press, or one on a dismissed job, takes nothing.
    assert.equal(await inStore(folder, takeJob(editor.id)), undefined);
    assert.equal(await inStore(folder, takeJob(keeper.id)), undefined);
    await atTime(folder, NOW + 2 * DAY, keepJobs(id, all));
    assert.deepEqual(await titles(folder), []);
    // A start that failed puts its job back, and only that one.
    await inStore(folder, putJobBack(editor.id));
    await inStore(folder, putJobBack(keeper.id));
    assert.deepEqual(await titles(folder), ["Map Editor, Gardens"]);
  }));

void test("stopping deletes the employer with every job kept of it, and no other's", () =>
  inFolder(async (folder) => {
    const id = await readOnce(folder);
    const other = await readOnce(folder, MILLPOND);
    await atTime(folder, NOW + DAY, keepJobs(other, [KEEPER]));
    await inStore(folder, stopFollowing(id));
    assert.deepEqual(
      (await inStore(folder, listEmployers)).map(({ name }) => name),
      ["ميل بوند"],
    );
    assert.deepEqual(await titles(folder), ["Orchard Keeper"]);
    assert.ok((await failure(folder, stopFollowing(id))) instanceof EmployerNotFound);
    // An answer that comes after the stop is of nobody the person follows.
    assert.equal(await inStore(folder, keepJobs(id, [KEEPER])), false);
    assert.equal(await inStore(folder, keepProblem(id, "gone")), false);
  }));

void test("an employer followed again waits for the moment its list may be asked for", () =>
  inFolder(async (folder) => {
    await atTime(folder, NOW, followEmployer(ORCHARD, NOW + 5 * HOUR));
    assert.deepEqual(await due(folder, NOW + HOUR), []);
    assert.deepEqual(await due(folder, NOW + 5 * HOUR), ["orchardlane"]);
  }));
