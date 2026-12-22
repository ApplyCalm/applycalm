// What an application keeps of the form its person sent: Applied once the page said it arrived, or
// a line that asks (PRD, Journey B step 9).
import assert from "node:assert/strict";
import { test } from "node:test";
import { runsOf } from "../src/runs.ts";
import { appliedByItself, noteMaybeSent } from "../src/sent-forms.ts";
import { keptRecord, moveApplication } from "../src/tracking.ts";
import { approved, atTime, inStore, iso, MINUTE, NOW, status } from "./filling.ts";
import { inFolder } from "./folder.ts";

const SITE = "apply.workable.example";

/** The events of the application's last run that this file is about. */
const noted = async (folder: string, application: number) =>
  (await inStore(folder, runsOf(application)))
    .flatMap((run) => run.events)
    .filter(({ kind }) => kind === "applied" || kind === "maybeSent");

void test("a form its page said arrived moves the application to Applied, with the day and the status before", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, appliedByItself(application, SITE));
    assert.deepEqual(await status(folder), [{ status: "applied" }]);
    assert.deepEqual(await noted(folder, application), [
      { kind: "applied", site: SITE, from: "in_progress", at: iso(NOW + MINUTE) },
    ]);
    const { moves, cv } = await inStore(folder, keptRecord(folder, application));
    assert.deepEqual(moves, [{ status: "applied", at: iso(NOW + MINUTE), site: SITE }]);
    assert.equal(cv?.file, "resume.pdf");
  }));

void test("an application the person moved out of work first keeps the status they chose", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, moveApplication(application, "archived"));
    await atTime(folder, NOW + 2 * MINUTE, appliedByItself(application, SITE));
    await atTime(folder, NOW + 2 * MINUTE, noteMaybeSent(application, SITE));
    assert.deepEqual(await status(folder), [{ status: "archived" }]);
    assert.deepEqual(await noted(folder, application), []);
  }));

void test("only the last form that may have been the application asks, and none once it is applied", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, noteMaybeSent(application, SITE));
    await atTime(folder, NOW + 2 * MINUTE, noteMaybeSent(application, SITE));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.deepEqual(await noted(folder, application), [
      { kind: "maybeSent", site: SITE, at: iso(NOW + 2 * MINUTE) },
    ]);
    await atTime(folder, NOW + 3 * MINUTE, appliedByItself(application, SITE));
    assert.deepEqual(
      (await noted(folder, application)).map(({ kind }) => kind),
      ["applied"],
    );
  }));

void test("the way back leaves both moves in the record, and only the first names the site", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, appliedByItself(application, SITE));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "in_progress"));
    await atTime(folder, NOW + 3 * MINUTE, moveApplication(application, "applied"));
    const { moves } = await inStore(folder, keptRecord(folder, application));
    assert.deepEqual(moves, [
      { status: "applied", at: iso(NOW + MINUTE), site: SITE },
      { status: "in_progress", at: iso(NOW + 2 * MINUTE) },
      { status: "applied", at: iso(NOW + 3 * MINUTE) },
    ]);
  }));
