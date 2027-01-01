// Follow-up reminders (ROADMAP, Phase 5): one day for each application the person sent.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import {
  ApplicationNotFound,
  type ApplicationStatus,
  listApplications,
} from "../src/applications.ts";
import { proposeCv, skipFit } from "../src/fit.ts";
import { listFollowUps, NotApplied, setFollowUp, takeDue } from "../src/follow-ups.ts";
import { appliedByItself, lastMoveOf } from "../src/sent-forms.ts";
import { moveApplication } from "../src/tracking.ts";
import { approved, atTime, failure, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { columns, FIT, REASONS, recorded } from "./fit-job.ts";
import { inFolder } from "./folder.ts";

const DAY = "2026-12-10";
const LATER = "2026-12-14";
const reminders = (folder: string) => inStore(folder, listFollowUps);
const by = (day: string) => takeDue((dueOn) => dueOn <= day);
/** An application its person moved to Applied, with its reminder on `DAY`. */
const sent = async (folder: string) => {
  const application = await approved(folder);
  await atTime(folder, NOW + MINUTE, moveApplication(application, "applied", DAY));
  return application;
};

void test("an application the person moves to Applied gets the reminder of the day given", () =>
  inFolder(async (folder) => {
    const application = await sent(folder);
    assert.deepEqual(await reminders(folder), [{ application, dueOn: DAY }]);
  }));

void test("a move to Applied with no day sets no reminder, as when they are off", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW, moveApplication(application, "applied"));
    assert.deepEqual(await reminders(folder), []);
  }));

void test("an application its page moved to Applied gets the reminder too", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const since = await inStore(folder, lastMoveOf(application));
    const arriving = appliedByItself(application, "apply.workable.example", since, DAY);
    await atTime(folder, NOW, arriving);
    assert.deepEqual(await reminders(folder), [{ application, dueOn: DAY }]);
  }));

void test("a second move to the status it has leaves the day the person set", () =>
  inFolder(async (folder) => {
    const application = await sent(folder);
    await inStore(folder, setFollowUp(application, LATER));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "applied", DAY));
    assert.deepEqual(await reminders(folder), [{ application, dueOn: LATER }]);
  }));

const AWAY: readonly ApplicationStatus[] = ["in_progress", "interview", "archived"];
for (const status of AWAY)
  void test(`a move from Applied to ${status} ends the reminder, and the way back starts afresh`, () =>
    inFolder(async (folder) => {
      const application = await sent(folder);
      await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, status, DAY));
      assert.deepEqual(await reminders(folder), []);
      await atTime(folder, NOW + 3 * MINUTE, moveApplication(application, "applied"));
      assert.deepEqual(await reminders(folder), []);
    }));

void test("a skip on the CV card of an application already sent ends the reminder too", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW + MINUTE, moveApplication(application, "applied", DAY));
    assert.deepEqual(await reminders(folder), [{ application, dueOn: DAY }]);
    await atTime(folder, NOW + 2 * MINUTE, skipFit(application));
    assert.deepEqual(await columns(folder), [{ status: "archived", cv: null }]);
    assert.deepEqual(await reminders(folder), []);
  }));

void test("the person changes the day and removes the reminder, and the application's own change stays", () =>
  inFolder(async (folder) => {
    const application = await sent(folder);
    await atTime(folder, NOW + 2 * MINUTE, setFollowUp(application, LATER));
    assert.deepEqual(await reminders(folder), [{ application, dueOn: LATER }]);
    await atTime(folder, NOW + 3 * MINUTE, setFollowUp(application, null));
    assert.deepEqual(await reminders(folder), []);
    const [listed] = await inStore(folder, listApplications);
    assert.equal(listed?.updatedAt, iso(NOW + MINUTE));
  }));

void test("only an application that is Applied takes a reminder", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    assert.deepEqual(
      await failure(folder, setFollowUp(application, DAY)),
      new NotApplied({ id: application }),
    );
    assert.deepEqual(
      await failure(folder, setFollowUp(application + 1, DAY)),
      new ApplicationNotFound({ id: application + 1 }),
    );
    assert.deepEqual(await reminders(folder), []);
  }));

void test("a reminder is told of once, and once more on a new day", () =>
  inFolder(async (folder) => {
    const application = await sent(folder);
    assert.deepEqual(await inStore(folder, by("2026-12-09")), []);
    assert.deepEqual(await inStore(folder, by(DAY)), [application]);
    assert.deepEqual(await inStore(folder, by(DAY)), []);
    assert.deepEqual(await reminders(folder), [{ application, dueOn: DAY }]);
    await inStore(folder, setFollowUp(application, LATER));
    assert.deepEqual(await inStore(folder, by(DAY)), []);
    assert.deepEqual(await inStore(folder, by(LATER)), [application]);
  }));

void test("the same day set again is not told of twice", () =>
  inFolder(async (folder) => {
    const application = await sent(folder);
    const all = takeDue(() => true);
    assert.deepEqual(await inStore(folder, all), [application]);
    await inStore(folder, setFollowUp(application, DAY));
    assert.deepEqual(await inStore(folder, all), []);
  }));

void test("a day that is no day of the calendar is refused", () =>
  inFolder(async (folder) => {
    const application = await sent(folder);
    await inStore(folder, setFollowUp(application, LATER));
    assert.deepEqual(await reminders(folder), [{ application, dueOn: LATER }]);
    await inStore(folder, setFollowUp(application, DAY));
    for (const day of ["2026-02-30", "2026-1-3", "soon", "2026-12-10T09:00:00.000Z"])
      await assert.rejects(inStore(folder, Effect.orDie(setFollowUp(application, day))), /dueOn/);
    assert.deepEqual(await reminders(folder), [{ application, dueOn: DAY }]);
  }));
