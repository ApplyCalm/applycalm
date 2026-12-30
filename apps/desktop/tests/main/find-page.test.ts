// Reading the page the person has open for its jobs (ARCHITECTURE §6.6).
import assert from "node:assert/strict";
import { keepOffSites } from "@applycalm/browser-engine/guard/managed";
import { test } from "node:test";
import type { Move } from "../../src/main/find-hold.ts";
import { readList, refusalOf, unlessMoved } from "../../src/main/find-page.ts";

void test("a page that goes away while it is read counts as unreadable, and the error is told", async () => {
  const gone = new Error("Frame was detached");
  const failed: unknown[] = [];
  const aside = () => Promise.reject(gone);
  const read = await readList({ aside }, new Set(), (error) => failed.push(error));
  assert.deepEqual(read, { refused: "unreadable" });
  assert.deepEqual(failed, [gone]);
});

/** A page that tells of its moves, and how many hear them. */
function telling() {
  const hears = new Set<(move: Move) => void>();
  const page = { isGone: false, heard: () => hears.size };
  const tells = {
    moves: (heard: (move: Move) => void) => {
      hears.add(heard);
      return () => hears.delete(heard);
    },
    gone: () => page.isGone,
  };
  const moves = (sameDocument: boolean) => {
    for (const heard of hears)
      heard({ url: "https://jobs.example.com/", sameDocument, byPage: true });
  };
  return { page, tells, moves };
}

void test("an error of a read is noted, unless its page moved to another document or closed", async () => {
  const { page, tells, moves } = telling();
  const failed: unknown[] = [];
  const reads = (error: string, meanwhile: () => void) =>
    unlessMoved(
      tells,
      (noted) => failed.push(noted),
      async (hears) => {
        assert.equal(page.heard(), 1);
        meanwhile();
        hears(error);
        return error;
      },
    );
  assert.equal(await reads("no move", () => undefined), "no move");
  await reads("another document", () => moves(false));
  await reads("a filter in its address", () => moves(true));
  // Each read hears of its own moves alone.
  await reads("no move since", () => undefined);
  await reads("closed", () => (page.isGone = true));
  assert.deepEqual(failed, ["no move", "a filter in its address", "no move since"]);
});

const never = () => assert.fail("no error was told");

void test("the moves of a page are heard no more once its read has ended, also when that threw", async () => {
  const { page, tells } = telling();
  await unlessMoved(tells, never, () => Promise.resolve());
  assert.equal(page.heard(), 0);
  const broken = new Error("Made-up failure");
  await assert.rejects(
    unlessMoved(tells, never, () => Promise.reject(broken)),
    broken,
  );
  assert.equal(page.heard(), 0);
});

void test("a page on a site an organisation keeps the agent off is not read", (t) => {
  t.after(() => keepOffSites([]));
  assert.equal(refusalOf("https://jobs.kestrel.example/berlin"), undefined);
  keepOffSites(["kestrel.example"]);
  assert.equal(refusalOf("https://jobs.kestrel.example/berlin"), "keptOff");
  assert.equal(refusalOf("https://jobs.orchard-lane.example/berlin"), undefined);
});
