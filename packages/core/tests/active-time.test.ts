// How long the person was active in an application, as its record keeps it (ROADMAP, Phase 1 exit
// test).
import assert from "node:assert/strict";
import { join } from "node:path";
import { deleteApplication } from "../src/delete.ts";
import { test } from "node:test";
import { activeTimeOf, addActiveTime } from "../src/active-time.ts";
import { listApplications } from "../src/applications.ts";
import { keptRecord } from "../src/tracking.ts";
import { approved, atTime, inStore, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

void test("active time adds up in the application's record, and moves the application nowhere in the list", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    assert.equal(await inStore(folder, activeTimeOf(application)), 0);
    const changed = async () =>
      (await inStore(folder, listApplications)).map(({ updatedAt }) => updatedAt);
    const before = await changed();
    await atTime(folder, NOW + MINUTE, addActiveTime(application, 31_000.4));
    await atTime(folder, NOW + 2 * MINUTE, addActiveTime(application, 2000));
    const { activeMs } = await inStore(folder, keptRecord(folder, application));
    assert.equal(activeMs, 33_000);
    await inStore(folder, addActiveTime(application, 1.6));
    assert.equal(await inStore(folder, activeTimeOf(application)), 33_002);
    assert.deepEqual(await changed(), before);
  }));

void test("the time in an application that is gone is kept for none", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const gone = await approved(folder);
    await inStore(folder, addActiveTime(application, 700));
    await inStore(folder, deleteApplication(folder, gone, join(folder, "downloading", "deleted")));
    await inStore(folder, addActiveTime(gone, 5000));
    assert.equal(await inStore(folder, activeTimeOf(application)), 700);
    assert.equal(await inStore(folder, activeTimeOf(gone)), 0);
  }));
