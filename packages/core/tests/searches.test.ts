// Saved searches, the named groups that hold applications (T3_FEATURES §1). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication, ApplicationNotFound, listApplications } from "../src/applications.ts";
import { deleteApplication } from "../src/delete.ts";
import {
  addedTo,
  addSearch,
  listSearches,
  moveSearch,
  putInSearch,
  removeSearch,
  renameSearch,
  SearchNotFound,
} from "../src/searches.ts";
import { listThreadStates, setPinned, setSnoozed } from "../src/threads.ts";
import { failure, inStore, KESTREL } from "./filling.ts";
import { inFolder } from "./folder.ts";

const names = Effect.map(listSearches, (all) => all.map(({ name }) => name));
const searchOf = (id: number) =>
  Effect.map(
    listThreadStates,
    (states) => states.find((state) => state.applicationId === id)?.searchId ?? null,
  );
const three = Effect.all([
  addSearch("Backend roles, remote"),
  addSearch("وظائف التصميم"),
  addSearch("Maps in Leeds"),
]);

void test("searches keep the order they were made in, and a new name", () =>
  inFolder(async (folder) => {
    const [backend, design, maps] = await inStore(folder, three);
    await inStore(folder, renameSearch(design, "تصميم المنتجات"));
    assert.deepEqual(await inStore(folder, listSearches), [
      { id: backend, name: "Backend roles, remote" },
      { id: design, name: "تصميم المنتجات" },
      { id: maps, name: "Maps in Leeds" },
    ]);
  }));

void test("a search moves before another, or to the end", () =>
  inFolder(async (folder) => {
    const [backend, design, maps] = await inStore(folder, three);
    await inStore(folder, moveSearch(backend, backend));
    assert.deepEqual(await inStore(folder, names), [
      "Backend roles, remote",
      "وظائف التصميم",
      "Maps in Leeds",
    ]);
    await inStore(folder, moveSearch(maps, backend));
    assert.deepEqual(await inStore(folder, names), [
      "Maps in Leeds",
      "Backend roles, remote",
      "وظائف التصميم",
    ]);
    await inStore(folder, moveSearch(maps, null));
    await inStore(folder, moveSearch(design, design));
    assert.deepEqual(await inStore(folder, names), [
      "Backend roles, remote",
      "وظائف التصميم",
      "Maps in Leeds",
    ]);
  }));

void test("an application is in one search at most, and keeps its pin and its snooze", () =>
  inFolder(async (folder) => {
    const [backend, design] = await inStore(folder, three);
    const id = await inStore(folder, addApplication(KESTREL));
    assert.equal(await inStore(folder, searchOf(id)), null);
    await inStore(folder, putInSearch(id, backend));
    await inStore(folder, setPinned(id, true));
    await inStore(folder, setSnoozed(id, "2026-12-24T09:00:00.000Z"));
    await inStore(folder, putInSearch(id, design));
    assert.deepEqual(await inStore(folder, listThreadStates), [
      {
        applicationId: id,
        pinned: true,
        snoozedUntil: "2026-12-24T09:00:00.000Z",
        settledAt: null,
        searchId: design,
        name: null,
      },
    ]);
    await inStore(folder, putInSearch(id, null));
    assert.equal(await inStore(folder, searchOf(id)), null);
  }));

void test("a removed search leaves its applications in no search, and removes none", () =>
  inFolder(async (folder) => {
    const [backend, design] = await inStore(folder, three);
    const first = await inStore(folder, addApplication(KESTREL));
    const second = await inStore(folder, addApplication(KESTREL));
    await inStore(folder, putInSearch(first, backend));
    await inStore(folder, setPinned(first, true));
    await inStore(folder, putInSearch(second, design));
    await inStore(folder, removeSearch(backend));
    assert.deepEqual(await inStore(folder, names), ["وظائف التصميم", "Maps in Leeds"]);
    assert.equal((await inStore(folder, listApplications)).length, 2);
    const states = await inStore(folder, listThreadStates);
    assert.deepEqual(
      states.map(({ applicationId, pinned, searchId }) => ({ applicationId, pinned, searchId })),
      [
        { applicationId: first, pinned: true, searchId: null },
        { applicationId: second, pinned: false, searchId: design },
      ],
    );
  }));

void test("a new search never takes the number of a removed one, so no old address opens it", () =>
  inFolder(async (folder) => {
    const [, , last] = await inStore(folder, three);
    await inStore(folder, removeSearch(last));
    assert.equal(await inStore(folder, addSearch("Night shifts")), last + 1);
  }));

void test("a deleted application leaves its search, which stays", () =>
  inFolder(async (folder) => {
    const [backend] = await inStore(folder, three);
    const id = await inStore(folder, addApplication(KESTREL));
    await inStore(folder, putInSearch(id, backend));
    await inStore(folder, deleteApplication(folder, id, join(folder, "downloading", "deleted")));
    assert.deepEqual(await inStore(folder, listThreadStates), []);
    assert.equal((await inStore(folder, names)).length, 3);
  }));

void test("a search or an application that is gone refuses the change and changes nothing", () =>
  inFolder(async (folder) => {
    const [backend] = await inStore(folder, three);
    const id = await inStore(folder, addApplication(KESTREL));
    await inStore(folder, putInSearch(id, backend));
    for (const change of [
      renameSearch(99, "Gone"),
      moveSearch(99, backend),
      moveSearch(backend, 99),
      removeSearch(99),
      putInSearch(id, 99),
    ])
      assert.ok((await failure(folder, change)) instanceof SearchNotFound);
    assert.ok((await failure(folder, putInSearch(99, backend))) instanceof ApplicationNotFound);
    assert.equal(await inStore(folder, searchOf(id)), backend);
    assert.equal((await inStore(folder, names))[0], "Backend roles, remote");
  }));

void test("a new application starts in its search, or not at all when the search is gone", () =>
  inFolder(async (folder) => {
    const [backend] = await inStore(folder, three);
    const added = await inStore(folder, addedTo(backend, addApplication(KESTREL)));
    assert.equal(await inStore(folder, searchOf(added)), backend);
    const loose = await inStore(folder, addedTo(null, addApplication(KESTREL)));
    assert.equal(await inStore(folder, searchOf(loose)), null);
    await inStore(folder, removeSearch(backend));
    assert.deepEqual(
      await failure(folder, addedTo(backend, addApplication(KESTREL))),
      new SearchNotFound({ id: backend }),
    );
    assert.equal((await inStore(folder, listApplications)).length, 2);
  }));
