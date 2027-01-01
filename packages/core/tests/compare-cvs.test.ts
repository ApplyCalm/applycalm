// Which two versions of a CV belong together, who wrote each, and which one the person kept
// (T3_FEATURES row 36). Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { bringBack, keepOwnCv } from "../src/bring-back.ts";
import { comparison } from "../src/compare-cvs.ts";
import { deletedIn, deleteApplication } from "../src/delete.ts";
import { chooseAnother } from "../src/forks.ts";
import type { RunEvent } from "../src/run-events.ts";
import { rewriteEvents, runsOf } from "../src/runs.ts";
import { askForChanges } from "../src/tailor-ask.ts";
import { moveApplication } from "../src/tracking.ts";
import { approve, atTime, CHANGES, fork, inStore, tailored } from "./family.ts";
import { inFolder } from "./folder.ts";
import { carded, compared, LATER, ONE, start, tailors, TWO, versions } from "./two-cards.ts";

const beside = (folder: string, id: number) => inStore(folder, comparison(id));

const choices = async (folder: string, id: number) =>
  (await inStore(folder, runsOf(id)))
    .flatMap((run) => run.events)
    .filter((event) => event.kind === "cvChoice");

/** Changes each choice of a CV that `application` keeps. */
async function rechoose(
  folder: string,
  application: number,
  change: (event: Extract<RunEvent, { kind: "cvChoice" }>) => RunEvent,
) {
  for (const { id } of await inStore(folder, runsOf(application)))
    await inStore(
      folder,
      rewriteEvents(id, (event) => (event.kind === "cvChoice" ? change(event) : event)),
    );
}

void test("a version brought back is named by the model that wrote it, also once a change is off", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    await atTime(folder, LATER, bringBack(made));
    await approve(folder, application, []);
    assert.deepEqual(await versions(folder, application), [
      [application, [], "opus"],
      [made, TWO, "opus"],
    ]);
  }));

void test("a model that answers comments on a version brought back wrote the one that follows", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    await atTime(folder, LATER, bringBack(made));
    const comments = [
      { index: 0, line: "Cut the map's load time by half", text: "Shorter, please." },
    ];
    await atTime(folder, LATER, askForChanges(application, { comments, dropped: [] }));
    await tailors(folder, application, "gpt-5.4", CHANGES);
    assert.deepEqual((await versions(folder, application))?.[0], [application, CHANGES, "gpt-5.4"]);
  }));

void test("a copy's CV is named by the model that wrote it in the application it came from", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    await atTime(folder, LATER, deleteApplication(folder, made, deletedIn(folder, made)));
    const copy = await fork(folder, application);
    await approve(folder, application, []);
    assert.deepEqual(await versions(folder, copy), [
      [application, [], "gpt-5.4"],
      [copy, ONE, "gpt-5.4"],
    ]);
  }));

void test("the two of one press belong together, whichever copy is made after them", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    const both = await versions(folder, application);
    const third = await fork(folder, application);
    await approve(folder, third, []);
    assert.deepEqual(await versions(folder, application), both);
    assert.deepEqual(await beside(folder, application), {
      with: made,
      state: "made",
      pressed: true,
    });
    // The third one has its own two, which no press made.
    assert.deepEqual(await beside(folder, third), {
      with: application,
      state: "made",
      pressed: false,
    });
    for (const choice of await choices(folder, third)) assert.equal("two" in choice, false);
  }));

void test("a CV chosen anew ends the pair", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    await atTime(folder, LATER, chooseAnother(made));
    assert.equal(await beside(folder, application), undefined);
    const third = await fork(folder, application);
    await approve(folder, third, []);
    assert.equal((await beside(folder, application))?.with, third);
  }));

void test("a pair counts while each of the two names the other alone", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    const third = await fork(folder, application);
    await approve(folder, third, []);
    // As when the number of a deleted one came to stand for another application.
    await rechoose(folder, application, (event) => ({ ...event, two: { with: third } }));
    assert.equal((await beside(folder, application))?.pressed, false);
    assert.equal((await beside(folder, made))?.pressed, false);
  }));

void test("a deleted, archived or applied one leaves nothing to compare and names no one", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    const pair = async () => [
      (await beside(folder, application))?.with,
      (await beside(folder, made))?.with,
    ];
    assert.deepEqual(await pair(), [made, application]);
    for (const status of ["archived", "applied"] as const) {
      await atTime(folder, LATER, moveApplication(made, status));
      assert.equal(await beside(folder, application), undefined);
      assert.equal(await beside(folder, made), undefined);
      await atTime(folder, LATER, moveApplication(made, "needs_you"));
      assert.deepEqual(await pair(), [made, application]);
    }
    await atTime(folder, LATER, deleteApplication(folder, made, deletedIn(folder, made)));
    assert.equal(await beside(folder, application), undefined);
  }));

void test("two models that made the same version are told so, and a plain copy is not", () =>
  inFolder(async (folder) => {
    const { application, given } = await carded(folder);
    const made = await start(folder, application, given);
    await tailors(folder, application, "gpt-5.4", ONE);
    assert.deepEqual(await beside(folder, application), {
      with: made,
      state: "due",
      pressed: true,
    });
    assert.equal(await beside(folder, made), undefined);
    await tailors(folder, made, "opus", ONE);
    for (const [id, other] of [
      [application, made],
      [made, application],
    ] as const)
      assert.deepEqual(await beside(folder, id), { with: other, state: "alike", pressed: true });
  }));

void test("two of a press are not called the same once one is approved, until one is kept", () =>
  inFolder(async (folder) => {
    const { application, given } = await carded(folder);
    const made = await start(folder, application, given);
    await tailors(folder, application, "gpt-5.4", ONE);
    // With one change left out, what is left says the same as the other version.
    await tailors(folder, made, "opus", CHANGES);
    await approve(folder, made, [0]);
    const ready = { state: "made", pressed: true };
    assert.deepEqual(await beside(folder, application), { with: made, ...ready });
    assert.deepEqual(await beside(folder, made), { with: application, ...ready });
    assert.deepEqual(await versions(folder, application), [
      [application, ONE, "gpt-5.4"],
      [made, ONE, "opus"],
    ]);
    await atTime(folder, LATER, bringBack(made));
    assert.equal((await beside(folder, made))?.state, "alike");
  }));

void test("a plain copy whose CV is the first one's has nothing beside it", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const copy = await fork(folder, id);
    assert.equal(await beside(folder, copy), undefined);
  }));

void test("a version brought back is the one kept, until its person gives it up", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    await atTime(folder, LATER, bringBack(made));
    const kept = { with: made, state: "alike", pressed: true, kept: made };
    assert.deepEqual(await beside(folder, application), kept);
    assert.deepEqual(await beside(folder, made), { ...kept, with: application });
    assert.deepEqual((await choices(folder, application)).at(-1)?.two, { with: made, kept: made });
    await atTime(folder, LATER, keepOwnCv(application));
    assert.deepEqual(await beside(folder, application), {
      with: made,
      state: "made",
      pressed: true,
    });
  }));

void test("a version brought from a copy no press made ends the pair", () =>
  inFolder(async (folder) => {
    const { application } = await compared(folder);
    const third = await fork(folder, application);
    await approve(folder, third, []);
    const from = (await choices(folder, third)).at(-1);
    assert.ok(from);
    const before = await choices(folder, application);
    await atTime(folder, LATER, bringBack(third));
    const after = await choices(folder, application);
    assert.equal(after.length, before.length + 1);
    const last = after.at(-1);
    assert.ok(last);
    assert.equal(last.cv, from.cv);
    assert.equal("two" in last, false);
    assert.equal(await beside(folder, application), undefined);
  }));

void test("a build from before two models reads the choice of a CV that names a second one", () =>
  inFolder(async (folder) => {
    const { application } = await compared(folder);
    // The event as builds before this one know it (run-events.ts of 1e2082238).
    const Older = Schema.Struct({
      kind: Schema.Literal("cvChoice"),
      cv: Schema.Int,
      at: Schema.String,
    });
    const [choice] = await choices(folder, application);
    assert.ok(choice?.two);
    assert.ok(Schema.is(Older)(choice));
    // And this build reads theirs, which names none.
    await rechoose(folder, application, ({ kind, cv, at }) => ({ kind, cv, at }));
    assert.equal((await beside(folder, application))?.pressed, false);
  }));
