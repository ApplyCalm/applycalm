// Counts that leave the computer for good: past their time, by the person's word and in an export.
// Made-up data only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DATABASE_FILE, storageLayer } from "@applycalm/core/storage";
import { clearUsage, keepUsageFor, startUsage, usageFrom } from "@applycalm/core/usage";
import { Effect } from "effect";
import { dropOld, forgetting } from "../../src/main/usage-forget.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { exportMarked } from "../../src/main/workspace-export.ts";
import { testFolder } from "./folder.ts";

const DAY = 86_400_000;

/** A workspace with a turn of each of `ages` in days, whose model no other word on disk holds. */
async function counted(name: string, ages: readonly number[]) {
  const folder = testFolder(name);
  const workspace = openWorkspace(folder);
  for (const age of ages)
    await workspace(
      startUsage(
        {
          turn: `turn-${String(age)}`,
          at: new Date(Date.now() - age * DAY).toISOString(),
          provider: "codex",
          account: null,
        },
        `model-of-${String(age)}-days`,
      ),
    );
  /** Whether a file of the database still holds the model of the turn `age` days ago. */
  const onDisk = (age: number) =>
    [DATABASE_FILE, `${DATABASE_FILE}-wal`].some((file) =>
      readFileSync(join(folder, file)).includes(`model-of-${String(age)}-days`),
    );
  return { workspace, folder, onDisk, failed: assert.ifError };
}

void test("counts past their time leave the disk, and the others stay", async () => {
  const { onDisk, ...of } = await counted("usage-old", [100, 3]);
  assert.deepEqual([onDisk(100), onDisk(3)], [true, true]);
  await dropOld(of);
  assert.deepEqual([onDisk(100), onDisk(3)], [false, true]);
});

void test("counts the person deletes, or keeps for fewer days, leave the disk at once", async () => {
  const { onDisk, ...of } = await counted("usage-gone", [60, 3]);
  await forgetting(of, keepUsageFor(30));
  assert.deepEqual([onDisk(60), onDisk(3)], [false, true]);
  await forgetting(of, clearUsage);
  assert.equal(onDisk(3), false);
});

void test("an export holds no count past its time, though nobody opened the page since", async () => {
  const { onDisk, ...of } = await counted("usage-export", [100, 3]);
  const copy = await exportMarked(of, testFolder("usage-exports"));
  const rows = await Effect.runPromise(
    usageFrom(new Date(0).toISOString()).pipe(Effect.provide(storageLayer(copy))),
  );
  assert.deepEqual(
    rows.map(({ turn }) => turn),
    ["turn-3"],
  );
  assert.equal(readFileSync(join(copy, DATABASE_FILE)).includes("model-of-100-days"), false);
  assert.equal(onDisk(100), false);
});
