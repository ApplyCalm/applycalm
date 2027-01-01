// What an application keeps of the form its person sent: Applied once the page said it arrived, or
// a line that asks (PRD, Journey B step 9).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { fillAgain, handOff } from "../src/fill.ts";
import { sentOf } from "../src/fork-hold.ts";
import { noteHeld, noteLetGo } from "../src/held-forms.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { endRun, runsOf, startRun } from "../src/runs.ts";
import { appliedByItself, lastMoveOf, noteMaybeSent, noteNotArrived } from "../src/sent-forms.ts";
import { sentTimes } from "../src/sent-times.ts";
import { keptRecord, moveApplication } from "../src/tracking.ts";
import { approved, atTime, inStore, iso, MINUTE, NOW, status } from "./filling.ts";
import { inFolder } from "./folder.ts";

const SITE = "apply.workable.example";

/** Moves the application as its form's page said it arrived, with no move of the person's since. */
const arrives = (application: number) =>
  Effect.flatMap(lastMoveOf(application), (since) => appliedByItself(application, SITE, since));

/** The events of the application's last run that this file is about. */
const noted = async (folder: string, application: number) =>
  (await inStore(folder, runsOf(application)))
    .flatMap((run) => run.events)
    .filter(({ kind }) => kind === "applied" || kind === "maybeSent");

void test("a form its page said arrived moves the application to Applied, with the day and the status before", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, arrives(application));
    assert.deepEqual(await status(folder), [{ status: "applied" }]);
    assert.equal((await inStore(folder, sentTimes)).get(application), iso(NOW + MINUTE));
    assert.deepEqual(await noted(folder, application), [
      { kind: "applied", site: SITE, from: "in_progress", at: iso(NOW + MINUTE) },
    ]);
    const { moves, cv } = await inStore(folder, keptRecord(folder, application));
    assert.deepEqual(moves, [{ status: "applied", at: iso(NOW + MINUTE), site: SITE }]);
    assert.equal(cv?.file, "resume.pdf");
  }));

void test("a form the person says did not arrive is filled again on their word, and its line asks no more", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const ready = { reason: "ready_to_submit" as const, message: "Read it, then submit." };
    await atTime(folder, NOW, noteHeld(application, { form: "a", site: SITE }));
    await atTime(folder, NOW, noteLetGo(application, "a"));
    await atTime(folder, NOW, handOff(fill, ready));
    await atTime(folder, NOW, endRun(fill, "ended"));
    await atTime(folder, NOW + MINUTE, noteHeld(application, { form: "b", site: SITE }));
    await atTime(folder, NOW + MINUTE, noteLetGo(application, "b"));
    await atTime(folder, NOW + MINUTE, noteMaybeSent(application, SITE));
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, fillAgain(application)), false);
    assert.equal(await inStore(folder, sentOf(application)), "maybe");
    await inStore(folder, noteNotArrived(application));
    assert.equal(await inStore(folder, sentOf(application)), null);
    assert.deepEqual(await noted(folder, application), [
      { kind: "maybeSent", site: SITE, notArrived: true, at: iso(NOW + MINUTE) },
    ]);
    assert.equal(await atTime(folder, NOW + 3 * MINUTE, fillAgain(application)), true);
    // One they send after that asks on a line of its own.
    await atTime(folder, NOW + 4 * MINUTE, noteMaybeSent(application, SITE));
    assert.equal(await inStore(folder, sentOf(application)), "maybe");
  }));

void test("an application the person moved out of work first keeps the status they chose", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, moveApplication(application, "archived"));
    await atTime(folder, NOW + 2 * MINUTE, arrives(application));
    await atTime(folder, NOW + 2 * MINUTE, noteMaybeSent(application, SITE));
    assert.deepEqual(await status(folder), [{ status: "archived" }]);
    assert.deepEqual(await noted(folder, application), []);
  }));

void test("an application the person moved while its form was on its way keeps their choice, and its line asks", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const since = await inStore(folder, lastMoveOf(application));
    await atTime(folder, NOW + MINUTE, moveApplication(application, "applied"));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "in_progress"));
    const settling = appliedByItself(application, SITE, since);
    assert.equal(await atTime(folder, NOW + 3 * MINUTE, settling), "maybeSent");
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.deepEqual(await noted(folder, application), [
      { kind: "maybeSent", site: SITE, at: iso(NOW + 3 * MINUTE) },
    ]);
  }));

void test("only the last form that may have been the application asks, and none once it is applied", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, noteMaybeSent(application, SITE));
    const first = (await inStore(folder, runsOf(application))).at(-1);
    assert.ok(first);
    await atTime(folder, NOW + MINUTE, endRun(first.id, "ended"));
    const next = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 2 * MINUTE, noteMaybeSent(application, SITE));
    const notices = (await inStore(folder, runsOf(application))).filter(({ events }) =>
      events.some((e) => e.kind === "maybeSent"),
    );
    assert.deepEqual(
      notices.map(({ id }) => id),
      [next],
    );
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.deepEqual(await noted(folder, application), [
      { kind: "maybeSent", site: SITE, at: iso(NOW + 2 * MINUTE) },
    ]);
    await atTime(folder, NOW + 3 * MINUTE, arrives(application));
    assert.deepEqual(
      (await noted(folder, application)).map(({ kind }) => kind),
      ["applied"],
    );
  }));

void test("the way back leaves both moves in the record, and only the first names the site", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, arrives(application));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "in_progress"));
    await atTime(folder, NOW + 3 * MINUTE, moveApplication(application, "applied"));
    const { moves } = await inStore(folder, keptRecord(folder, application));
    assert.deepEqual(moves, [
      { status: "applied", at: iso(NOW + MINUTE), site: SITE },
      { status: "in_progress", at: iso(NOW + 2 * MINUTE) },
      { status: "applied", at: iso(NOW + 3 * MINUTE) },
    ]);
  }));

void test("an application whose posting closed while its form was on its way stays, and its line asks", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const since = await inStore(folder, lastMoveOf(application));
    await atTime(folder, NOW + MINUTE, keepPostingAnswer(application, "closed"));
    const settling = appliedByItself(application, SITE, since, "2027-01-15");
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, settling), "maybeSent");
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.deepEqual(await noted(folder, application), [
      { kind: "maybeSent", site: SITE, at: iso(NOW + 2 * MINUTE) },
    ]);
  }));
