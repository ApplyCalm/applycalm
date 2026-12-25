// What the rest of the app makes of the applications kept for one job: Send it, the list once one
// is left alone, a phone, and a copy of the workspace. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { deletedIn, deleteApplication } from "@applycalm/core/delete";
import { familyOf, forkHold } from "@applycalm/core/fork-hold";
import { forkApplication, goOnPast } from "@applycalm/core/forks";
import { PhoneJob } from "@applycalm/core/phone-link/job";
import { backupDatabase } from "@applycalm/core/storage";
import { moveApplication } from "@applycalm/core/tracking";
import { Schema } from "effect";
import { listListedApplications, recordOf } from "../../src/main/applications-view.ts";
import { phoneAsker, Refused, THE_PAGE } from "../../src/main/asker.ts";
import { sentIt } from "../../src/main/held-send.ts";
import { phoneJob } from "../../src/main/phone-job.ts";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";
import { NO_TAB, viewOf } from "./phone-view.ts";

/** An application whose CV is approved, and its fork. */
async function pair(name: string) {
  const folder = testFolder(name);
  const workspace = openWorkspace(folder);
  const first = await approvedFill(workspace, folder, [ORCHARD]);
  const made = await workspace(forkApplication(folder, first));
  return { folder, workspace, first, made };
}

void test("Send it sends no held form while the person was not told that another was sent", async () => {
  const { workspace, first, made } = await pair("fork-send");
  const told: number[] = [];
  const sent: string[] = [];
  const send = (_: number, form: string) => {
    sent.push(form);
    return Promise.resolve(true);
  };
  const services = { workspace, changed: (id: number) => void told.push(id), held: { send } };
  const press = (asker = THE_PAGE) =>
    sentIt(services, { application: String(first), form: "one" }, asker);
  await press();
  assert.deepEqual([sent, told], [["one"], []]);
  await workspace(moveApplication(made, "applied"));
  await press();
  // The page reads the application again, which has the notice.
  assert.deepEqual([sent, told], [["one"], [first]]);
  await assert.rejects(press(phoneAsker(() => true, 1)), Refused);
  const hold = await workspace(forkHold(first));
  await workspace(goOnPast(first, hold?.key ?? ""));
  await press();
  assert.deepEqual(sent, ["one", "one"]);
});

void test("an application left alone after its fork was deleted belongs with no other", async () => {
  const { folder, workspace, first, made } = await pair("fork-alone");
  const families = async () =>
    (await workspace(listListedApplications)).map(({ family }) => family);
  assert.deepEqual(await families(), [String(first), String(first)]);
  await workspace(deleteApplication(folder, made, deletedIn(folder, made)));
  assert.deepEqual(await families(), [undefined]);
  assert.equal((await workspace(recordOf(folder, first))).family?.members.length, 1);
});

void test("a phone reads a fork, and sends the person to the computer for its form", async () => {
  const { workspace, first, made } = await pair("fork-phone");
  await workspace(moveApplication(made, "applied"));
  const job = await phoneJob(workspace, await viewOf(workspace, first), NO_TAB);
  assert.deepEqual(Schema.decodeUnknownSync(PhoneJob)(JSON.parse(JSON.stringify(job))), job);
  assert.deepEqual([job.waits, job.onComputer], ["agent", true]);
  const fork = await phoneJob(workspace, await viewOf(workspace, made), NO_TAB);
  assert.equal(fork.waits, null);
});

void test("a copy of the workspace keeps which applications belong together", async () => {
  const { folder, workspace, first } = await pair("fork-copy");
  const place = mkdtempSync(join(testFolder("fork-copies"), "place-"));
  const copy = await exportWorkspace(folder, place, {
    backupDb: (target) => workspace(backupDatabase(target)),
  });
  assert.deepEqual(await openWorkspace(copy)(familyOf(first)), await workspace(familyOf(first)));
});
