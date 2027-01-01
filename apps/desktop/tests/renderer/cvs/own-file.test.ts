// A press on the CVs page that chooses which file goes shows what is saved, the latest press last.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readAfter } from "../../../src/renderer/cvs/own-file.ts";
import { readsAround } from "../../../src/renderer/cvs/cv-reads.ts";
import { latestReads } from "../../../src/renderer/latest.ts";

void test("a slow read of an older press does not show over the newer one", async () => {
  let saved = "none";
  const reads: (() => void)[] = [];
  const shown: string[] = [];
  const latest = latestReads<string>((row) => shown.push(row));
  const readSaved = () => {
    const row = saved;
    return new Promise<string>((resolve) => reads.push(() => resolve(row)));
  };
  const ran: string[] = [];
  const reading = (how: string) => () => {
    ran.push(how);
    return latest.read(readSaved);
  };
  const { during } = readsAround({
    drop: () => undefined,
    read: reading("read"),
    again: reading("again"),
  });
  const actions = readAfter(
    {
      choose: async (_cv, own) => {
        saved = own ? "own" : "made";
      },
      add: async () => "added",
      show: async () => undefined,
    },
    during,
  );
  const older = actions.choose("1", true);
  await Promise.resolve();
  const newer = actions.choose("1", false);
  await Promise.resolve();
  assert.equal(reads.length, 2);
  reads[1]?.();
  await newer;
  reads[0]?.();
  await older;
  assert.deepEqual(shown, ["made"]);
  const added = actions.add("1");
  await Promise.resolve();
  reads[2]?.();
  assert.equal(await added, "added");
  assert.deepEqual(shown, ["made", "made"], "each step alone is read after");
  // A read the person's own step asks for says when it fails.
  assert.deepEqual(ran, ["again", "again", "again"]);
});
