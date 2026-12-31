// The days of use that the desktop app sends to ApplyCalm's own server for a person who turned that
// on. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { AppTooOld } from "@applycalm/server-contract/refusals";
import type { Effect } from "effect";
import type { useBetween } from "@applycalm/core/day-of-use";
import { StandInServer } from "../../../../packages/server-contract/tests/stand-in.ts";
import { senderOfDays } from "../../src/main/server-counts.ts";
import { USE_COUNTS_FILE, UseCounts } from "../../src/main/use-counts.ts";
import { tempFolder } from "../temp-folder.ts";

type Use = Effect.Success<ReturnType<typeof useBetween>>;
const USE: Use = {
  applications: { started: 2, sent: 1 },
  searches: 0,
  tools: ["codex", "a tool of an older build"],
  turns: { done: 4, stopped: 0, failed: { limit: 0, signedOut: 1, other: 0 } },
  phone: false,
};

/** The app on a computer whose clock the test sets, in the computer's own time zone. */
const computer = () => {
  const data = tempFolder("use-counts");
  const server = new StandInServer();
  const asked: { from: string; to: string }[] = [];
  const clock = { now: new Date(2026, 11, 30, 15, 0) };
  const at = { address: "https://server.example", version: "0.2.0", fetch: server.fetch };
  const starts = () =>
    new UseCounts({
      data,
      use: async (from, to) => {
        asked.push({ from, to });
        return USE;
      },
      send: senderOfDays(at),
      language: () => "ar",
      system: "darwin",
      now: () => clock.now,
    });
  return {
    server,
    asked,
    starts,
    counts: starts(),
    kept: join(data, USE_COUNTS_FILE),
    /** It is `hour` o'clock on the day `days` after the first. */
    goesTo: (days: number, hour = 9) => void (clock.now = new Date(2026, 11, 30 + days, hour, 0)),
  };
};
const iso = (days: number, hour = 0) => new Date(2026, 11, 30 + days, hour, 0).toISOString();

void test("nothing is kept, read or sent while the person has not turned it on", async () => {
  const { asked, counts, goesTo, kept, server } = computer();
  await counts.turned(false);
  await counts.look();
  goesTo(1);
  await counts.look();
  assert.deepEqual([asked, server.versions.size, existsSync(kept)], [[], 0, false]);
});

void test("a day goes out once it is over, from the moment the person turned it on", async () => {
  const { asked, counts, goesTo, server } = computer();
  await counts.turned(true);
  await counts.look();
  assert.equal(server.days.length, 0);
  goesTo(1);
  await counts.look();
  await counts.look();
  assert.deepEqual(asked, [{ from: iso(0, 15), to: iso(1) }]);
  assert.deepEqual(server.days, [
    {
      day: "2026-12-30",
      first: { ever: true, month: true, week: true },
      system: "mac",
      language: "ar",
      ...USE,
      tools: ["codex"],
    },
  ]);
  goesTo(2);
  await counts.look();
  assert.deepEqual(asked.at(-1), { from: iso(1), to: iso(2) });
});

void test("a day says whether it is the first of its week and of its month", async () => {
  // 30 December 2026 is a Wednesday, 1 January a Friday and 4 January a Monday.
  const { counts, goesTo, server } = computer();
  await counts.turned(true);
  for (const days of [1, 2, 3, 5, 6]) {
    goesTo(days);
    await counts.look();
  }
  const said = server.days.map(({ day, first }) => [day, first.ever, first.month, first.week]);
  assert.deepEqual(said, [
    ["2026-12-30", true, true, true],
    ["2026-12-31", false, false, false],
    ["2027-01-01", false, true, false],
    ["2027-01-02", false, false, false],
    ["2027-01-04", false, false, true],
  ]);
});

void test("a day in which the app never ran is not a day of use", async () => {
  const { goesTo, server, starts } = computer();
  await starts().turned(true);
  goesTo(4);
  const later = starts();
  await later.turned(true);
  await later.look();
  goesTo(5);
  await later.look();
  assert.deepEqual(
    server.days.map(({ day }) => day),
    ["2026-12-30", "2027-01-03"],
  );
});

void test("a day waits for the server, in turn, and for a week at most", async () => {
  const { counts, goesTo, server } = computer();
  await counts.turned(true);
  server.down = true;
  for (const days of [1, 2]) {
    goesTo(days);
    await counts.look();
  }
  server.down = false;
  server.tooOld = new AppTooOld();
  goesTo(8);
  await counts.look();
  assert.equal(server.days.length, 0);
  server.tooOld = undefined;
  await counts.look();
  assert.deepEqual(
    server.days.map(({ day, first }) => [day, first.ever]),
    [
      ["2026-12-31", true],
      ["2027-01-01", false],
    ],
  );
});

void test("turning it off deletes the days that were not sent, and starts over after that", async () => {
  const { asked, counts, goesTo, kept, server } = computer();
  await counts.turned(true);
  assert.equal(existsSync(kept), true);
  goesTo(1);
  const turning = counts.turned(false);
  await counts.look();
  await turning;
  assert.deepEqual([existsSync(kept), server.days], [false, []]);
  await counts.turned(true);
  goesTo(2);
  await counts.look();
  assert.deepEqual(asked, [{ from: iso(1, 9), to: iso(2) }]);
});

void test("the person can read what today comes to, also before they turn it on", async () => {
  const { asked, counts, goesTo, kept, server } = computer();
  const today = await counts.today();
  assert.deepEqual([today.day, today.first.ever], ["2026-12-30", true]);
  assert.deepEqual(asked, [{ from: iso(0), to: iso(1) }]);
  assert.deepEqual([existsSync(kept), server.versions.size], [false, 0]);
  await counts.turned(true);
  goesTo(1);
  await counts.look();
  const next = await counts.today();
  assert.deepEqual(
    [next.day, next.first],
    ["2026-12-31", { ever: false, month: false, week: false }],
  );
  // What the page shows is what goes out, but for what the rest of the day adds.
  goesTo(2);
  await counts.look();
  assert.deepEqual(server.days.at(-1), next);
});

void test("a file that something else changed starts the counts over", async () => {
  const { asked, counts, goesTo, kept } = computer();
  writeFileSync(kept, "{}");
  await counts.turned(true);
  goesTo(1);
  await counts.look();
  assert.deepEqual(asked, [{ from: iso(0, 15), to: iso(1) }]);
});
