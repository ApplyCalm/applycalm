import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fakeRepliesFile, fakeTasksFile } from "./app.ts";
import { heard, toldTasks } from "./job-steps.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-job-steps-"));
after(() => {
  rmSync(folder, { recursive: true, force: true });
});

const reply = JSON.stringify({ tool: "ac_profile_import_propose", reply: { result: "kept" } });

// The app appends each line, and its file exists between the append's open and its write: the
// Stop test on the CV import read it then, and failed on an empty line.
void test("a reply the app has not finished writing is not heard yet", () => {
  writeFileSync(fakeRepliesFile(folder), "");
  assert.deepEqual(heard(folder, "ac_profile_import_propose"), []);
  writeFileSync(fakeRepliesFile(folder), `${reply}\n${reply.slice(0, 12)}`);
  assert.deepEqual(heard(folder, "ac_profile_import_propose"), ["kept"]);
});

void test("a task the app has not finished writing is not told yet", () => {
  writeFileSync(fakeTasksFile(folder), "");
  assert.deepEqual(toldTasks(folder), []);
  writeFileSync(fakeTasksFile(folder), `${JSON.stringify("Sort the files")}\n"Sor`);
  assert.deepEqual(toldTasks(folder), ["Sort the files"]);
});
