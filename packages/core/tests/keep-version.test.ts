// The person keeps one of two versions of a CV, as they read it (T3_FEATURES row 36). Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { BringBackRefused } from "../src/bring-back.ts";
import { comparison } from "../src/compare-cvs.ts";
import { deletedIn, deleteApplication } from "../src/delete.ts";
import { dueTurn } from "../src/fit.ts";
import { keepVersion as keepsVersion, type TwoMade, VersionsChanged } from "../src/keep-version.ts";
import { runsOf } from "../src/runs.ts";
import { NoSuchChange, tailorings, waitingTailoring } from "../src/tailor.ts";
import { keepSwitches } from "../src/tailor-ask.ts";
import { approve, atTime, fork, inStore, startRun, tailored } from "./family.ts";
import { failure } from "./filling.ts";
import { inFolder } from "./folder.ts";
import { compared, LATER, ONE, TWO } from "./two-cards.ts";

const asRead = () => Effect.succeed(true);
/** The person keeps the version `which`, with no change turned off. */
const keepVersion = (
  id: number,
  which: "first" | "fork",
  unchanged: Parameters<typeof keepsVersion>[2],
) => keepsVersion(id, { which, off: [] }, unchanged);
const offIn = async (folder: string, id: number) => {
  const [last] = await inStore(folder, tailorings(id));
  return last?.event.kind === "tailor" ? last.event.brought?.off : undefined;
};
const patches = async (folder: string, id: number) =>
  (await inStore(folder, waitingTailoring(id)))?.patches;
const kept = async (folder: string, id: number) => (await inStore(folder, comparison(id)))?.kept;

void test("the first one's version stays where it is, and both cards know that it was kept", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    const [one, two] = [await patches(folder, application), await patches(folder, made)];
    assert.equal(await inStore(folder, keepVersion(made, "first", asRead)), application);
    for (const id of [application, made]) {
      assert.equal(await kept(folder, id), application);
      // It is not approved by this, so nothing starts.
      assert.equal(await inStore(folder, dueTurn(id)), "none");
    }
    assert.deepEqual([await patches(folder, application), await patches(folder, made)], [one, two]);
    // The person may change their mind.
    assert.equal(await inStore(folder, keepVersion(application, "fork", asRead)), application);
    assert.equal(await kept(folder, application), made);
    assert.deepEqual(await patches(folder, application), TWO);
  }));

void test("the version kept is the one the person read, or none is", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    const saved = async () => [
      await inStore(folder, runsOf(application)),
      await inStore(folder, runsOf(made)),
    ];
    const before = await saved();
    const read: TwoMade[] = [];
    const changed = (two: TwoMade) => Effect.sync(() => read.push(two) === 0);
    for (const which of ["first", "fork"] as const) {
      const why = await failure(folder, keepVersion(application, which, changed));
      assert.ok(why instanceof VersionsChanged);
    }
    assert.deepEqual(await saved(), before);
    assert.deepEqual(
      read.map(({ first, fork: other }) => [first.cv.patches, other.cv.patches]),
      [
        [ONE, TWO],
        [ONE, TWO],
      ],
    );
  }));

void test("with one of the two gone or at work again, none is kept", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    await atTime(folder, LATER, startRun(application, "codex"));
    const busy = await failure(folder, keepVersion(application, "fork", asRead));
    assert.ok(busy instanceof BringBackRefused);
    assert.equal(busy.reason, "working");
    assert.equal(await kept(folder, application), undefined);
    await atTime(folder, LATER, deleteApplication(folder, made, deletedIn(folder, made)));
    const runs = await inStore(folder, runsOf(application));
    const before = await patches(folder, application);
    const gone = await failure(folder, keepVersion(application, "first", asRead));
    assert.ok(gone instanceof VersionsChanged);
    assert.deepEqual(await inStore(folder, runsOf(application)), runs);
    assert.deepEqual(await patches(folder, application), before);
    assert.equal(await kept(folder, application), undefined);
  }));

void test("of a plain copy the first one's version is kept with no mark, as no press made the two", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const copy = await fork(folder, id);
    await approve(folder, copy, []);
    const before = await inStore(folder, runsOf(id));
    assert.equal(await inStore(folder, keepVersion(copy, "first", asRead)), id);
    assert.deepEqual(await inStore(folder, runsOf(id)), before);
  }));

void test("kept beside another copy, the first one's version leaves the two of the press unmarked", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    const third = await fork(folder, application);
    await approve(folder, third, []);
    const before = await inStore(folder, runsOf(application));
    assert.equal(await inStore(folder, keepVersion(third, "first", asRead)), application);
    assert.deepEqual(await inStore(folder, runsOf(application)), before);
    for (const id of [application, made]) assert.equal(await kept(folder, id), undefined);
  }));

void test("a change turned off in the copy is off in the first one too, until its person turns it on", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    const past = async () => await inStore(folder, runsOf(application));
    const before = await past();
    const no = keepsVersion(application, { which: "fork", off: [TWO.length] }, asRead);
    assert.ok((await failure(folder, no)) instanceof NoSuchChange);
    assert.deepEqual(await past(), before);
    await inStore(folder, keepsVersion(application, { which: "fork", off: [0] }, asRead));
    // The change is there to turn on again, in its place.
    assert.deepEqual(await patches(folder, application), TWO);
    assert.deepEqual(await offIn(folder, application), [0]);
    await inStore(folder, keepSwitches(application, []));
    assert.deepEqual(await offIn(folder, application), []);
    // The copy itself keeps what it had.
    assert.equal(await offIn(folder, made), undefined);
  }));

void test("an approved copy goes back with what was approved alone, so none of it is off", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    await approve(folder, made, []);
    await inStore(folder, keepsVersion(application, { which: "fork", off: [0] }, asRead));
    assert.deepEqual(await patches(folder, application), []);
    assert.equal(await offIn(folder, application), undefined);
  }));
