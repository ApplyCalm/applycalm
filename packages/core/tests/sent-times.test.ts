// Which applications count as sent, and since when, for the goal of a week.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "../src/applications.ts";
import { changeApplication } from "../src/runs.ts";
import { sentTimes } from "../src/sent-times.ts";
import { moveApplication } from "../src/tracking.ts";
import { atTime, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

type Status = Parameters<typeof moveApplication>[1];

/** The time that counts for an application that went through `moves`, a minute apart. */
async function countedAfter(...moves: readonly Status[]): Promise<string | undefined> {
  let counted: string | undefined;
  await inFolder(async (folder) => {
    const id = await inStore(
      folder,
      addApplication({
        company: "Kestrel Maps",
        roleTitle: "Map editor",
        location: null,
        sourceUrl: null,
        status: "in_progress",
      }),
    );
    for (const [index, status] of moves.entries())
      await atTime(folder, NOW + (index + 1) * MINUTE, moveApplication(id, status));
    const sent = await inStore(folder, sentTimes);
    assert.ok(sent.size < 2);
    counted = sent.get(id);
  });
  return counted;
}

void test("an application counts from the time it was sent, whatever came after", async () => {
  const at = iso(NOW + MINUTE);
  assert.equal(await countedAfter("applied"), at);
  assert.equal(await countedAfter("applied", "interview", "offer"), at);
  assert.equal(await countedAfter("applied", "archived"), at);
  assert.equal(await countedAfter("applied", "in_progress", "applied"), iso(NOW + 3 * MINUTE));
});

void test("a correction keeps the day saved before the workspace recorded status moves", () =>
  inFolder(async (folder) => {
    const id = await inStore(
      folder,
      addApplication({
        company: "Kestrel Maps",
        roleTitle: "Editor",
        location: null,
        sourceUrl: null,
        status: "applied",
      }),
    );
    await atTime(folder, NOW, changeApplication(id, { applied_at: iso(NOW) }));
    await atTime(folder, NOW + MINUTE, moveApplication(id, "interview"));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(id, "applied"));
    assert.equal((await inStore(folder, sentTimes)).get(id), iso(NOW));
  }));

void test("a status put right later does not count it as sent again", async () => {
  const at = iso(NOW + MINUTE);
  assert.equal(await countedAfter("applied", "interview", "applied"), at);
  assert.equal(await countedAfter("applied", "archived", "applied"), at);
  assert.equal(await countedAfter("applied", "archived", "applied", "archived"), at);
});

void test("one that was never sent, or that the person took back, does not count", async () => {
  assert.equal(await countedAfter(), undefined);
  assert.equal(await countedAfter("archived"), undefined);
  // Nobody knows the day of one that was never marked as applied.
  assert.equal(await countedAfter("interview"), undefined);
  assert.equal(await countedAfter("applied", "in_progress"), undefined);
  assert.equal(await countedAfter("applied", "in_progress", "archived"), undefined);
});

// Inbox comes before the application as well, and Move to offers it too.
void test("one put back in the Inbox was not sent, until it is marked again", async () => {
  assert.equal(await countedAfter("applied", "inbox"), undefined);
  assert.equal(await countedAfter("applied", "inbox", "archived"), undefined);
  assert.equal(await countedAfter("applied", "inbox", "applied"), iso(NOW + 3 * MINUTE));
  assert.equal(
    await countedAfter("applied", "inbox", "archived", "applied"),
    iso(NOW + 4 * MINUTE),
  );
  assert.equal(await countedAfter("interview", "applied"), iso(NOW + 2 * MINUTE));
});
