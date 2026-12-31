// The days of use that the desktop app sends to ApplyCalm's own server for a person who turned that
// on. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { AppTooOld } from "@applycalm/server-contract/refusals";
import type { Effect } from "effect";
import type { useBetween } from "@applycalm/core/day-of-use";
import { StandInServer } from "../../../../packages/server-contract/tests/stand-in.ts";
import { senderOfDays } from "../../src/main/server-counts.ts";
import { USE_COUNTS_FILE, UseCounts } from "../../src/main/use-counts.ts";
import { tempFolder } from "../temp-folder.ts";

/** Off that waited for the server would wait without end here. */
const LIMIT = { timeout: 5000 };

type Use = Effect.Success<ReturnType<typeof useBetween>>;
const USE: Use = {
  applications: { started: 2, sent: 1 },
  searches: 0,
  tools: ["codex", "a tool of an older build"],
  turns: { done: 4, stopped: 0, failed: { limit: 0, signedOut: 1, other: 0 } },
  phone: false,
};

const at = ({ fetch }: StandInServer) =>
  ({ address: "https://server.example", version: "0.2.0", fetch }) as const;

/** The app on a computer whose clock the test sets, in the computer's own time zone. */
const computer = () => {
  const data = tempFolder("use-counts");
  const server = new StandInServer();
  const asked: { from: string; to: string }[] = [];
  const network = { slow: Promise.resolve() };
  const send = senderOfDays(at(server));
  const clock = { now: new Date(2026, 11, 30, 15, 0), version: "0.2.0" };
  const starts = () =>
    new UseCounts({
      data,
      use: async (from, to) => {
        asked.push({ from, to });
        return USE;
      },
      send: async (day) => {
        const counted = await send(day);
        await network.slow;
        return counted;
      },
      version: clock.version,
      language: () => "ar",
      system: "darwin",
      now: () => clock.now,
    });
  return {
    server,
    network,
    asked,
    clock,
    /** The app starts again, with the counts on as the person left them. */
    startsAgain: () => {
      const counts = starts();
      counts.goesOn();
      return counts;
    },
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
      version: "0.2.0",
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
  const { counts, goesTo, server, startsAgain } = computer();
  await counts.turned(true);
  goesTo(4);
  const later = startsAgain();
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
  const { asked, goesTo, kept, startsAgain } = computer();
  writeFileSync(kept, "{}");
  const counts = startsAgain();
  await counts.look();
  goesTo(1);
  await counts.look();
  assert.deepEqual(asked, [{ from: iso(0, 15), to: iso(1) }]);
});

void test("off and on again while a day is on its way sends none of those that waited", async () => {
  const { asked, counts, goesTo, network, server, startsAgain } = computer();
  await counts.turned(true);
  server.down = true;
  goesTo(1);
  await counts.look();
  server.down = false;
  goesTo(2);
  const later = startsAgain();
  const answer = Promise.withResolvers<void>();
  network.slow = answer.promise;
  const looking = later.look();
  while (server.days.length === 0) await setImmediate();
  const turning = [later.turned(false), later.turned(true)];
  answer.resolve();
  await looking;
  await Promise.all(turning);
  await later.look();
  goesTo(3);
  await later.look();
  assert.deepEqual(
    server.days.map(({ day, first }) => [day, first.ever]),
    [
      ["2026-12-30", true],
      ["2027-01-01", true],
    ],
  );
  assert.deepEqual(asked.at(-1), { from: iso(2, 9), to: iso(3) });
});

void test(
  "off and on again holds at once, also when the app ends before the server answered",
  LIMIT,
  async () => {
    const { asked, counts, goesTo, network, server, startsAgain } = computer();
    await counts.turned(true);
    server.down = true;
    goesTo(1);
    await counts.look();
    server.down = false;
    goesTo(2);
    const answer = Promise.withResolvers<void>();
    network.slow = answer.promise;
    const looking = counts.look();
    while (server.days.length === 0) await setImmediate();
    await counts.turned(false);
    await counts.turned(true);
    // The app starts again, and the one that ended hears of its call no more.
    network.slow = Promise.resolve();
    const later = startsAgain();
    await later.look();
    goesTo(3);
    await later.look();
    assert.deepEqual(
      server.days.map(({ day }) => day),
      ["2026-12-30", "2027-01-01"],
    );
    assert.deepEqual(asked.at(-1), { from: iso(2, 9), to: iso(3) });
    answer.resolve();
    await looking;
    await later.look();
    assert.equal(server.days.length, 2);
  },
);

void test("turning it off leaves no days in a file that never came to its place", async () => {
  const { counts, kept } = computer();
  await counts.turned(true);
  writeFileSync(`${kept}.next`, "{}");
  await counts.turned(false);
  assert.deepEqual([existsSync(kept), existsSync(`${kept}.next`)], [false, false]);
});

void test("an On that cannot be written down leaves none of the days before it", async () => {
  const { counts, kept } = computer();
  await counts.turned(true);
  // No file can be written where a folder stands.
  mkdirSync(`${kept}.next`);
  const off = counts.turned(false);
  await assert.rejects(counts.turned(true));
  await off;
  assert.equal(existsSync(kept), false);
});

void test("days that could not be deleted are not sent once it is on again", async () => {
  const { asked, counts, goesTo, kept, server } = computer();
  await counts.turned(true);
  rmSync(kept);
  // A folder cannot be deleted as a file can.
  mkdirSync(kept);
  await assert.rejects(counts.turned(false));
  goesTo(1);
  await counts.look();
  rmSync(kept, { recursive: true });
  writeFileSync(
    kept,
    JSON.stringify({
      since: iso(-3),
      waiting: [{ day: "2026-12-29", from: iso(-1), version: "0.2.0" }],
    }),
  );
  await counts.turned(true);
  goesTo(2);
  await counts.look();
  assert.deepEqual(asked, [{ from: iso(1, 9), to: iso(2) }]);
  assert.equal(server.days.length, 1);
});

void test("a day belongs to the version that ran on it, whichever sends it", async () => {
  const { clock, counts, goesTo, server, startsAgain } = computer();
  await counts.turned(true);
  clock.version = "0.3.0";
  await startsAgain().look();
  goesTo(1);
  clock.version = "0.4.0";
  const later = startsAgain();
  await later.look();
  assert.deepEqual([server.days[0]?.version, (await later.today()).version], ["0.3.0", "0.4.0"]);
});

void test("a day that comes again for a traveller is counted once, and loses nothing", async () => {
  const { asked, counts, goesTo, server } = computer();
  await counts.turned(true);
  goesTo(1, 1);
  await counts.look();
  // The clock goes back over midnight, as after a flight to the west.
  goesTo(0, 18);
  await counts.look();
  assert.equal((await counts.today()).day, "2026-12-31");
  goesTo(1, 9);
  await counts.look();
  goesTo(2);
  await counts.look();
  assert.deepEqual(
    server.days.map(({ day }) => day),
    ["2026-12-30", "2026-12-31"],
  );
  assert.deepEqual(asked[0], { from: iso(0, 15), to: iso(1) });
  assert.deepEqual(asked.at(-1), { from: iso(1), to: iso(2) });
});

void test("a clock that was months ahead holds up no day once it is right again", async () => {
  const { counts, goesTo, server } = computer();
  await counts.turned(true);
  goesTo(200);
  await counts.look();
  goesTo(1);
  await counts.look();
  goesTo(2);
  await counts.look();
  assert.equal(server.days.at(-1)?.day, "2026-12-31");
});

void test("a clock that goes back never counts what came before the person turned it on", async () => {
  const { asked, counts, goesTo } = computer();
  goesTo(8);
  await counts.turned(true);
  for (const days of [1, 8, 9]) {
    goesTo(days);
    await counts.look();
  }
  // The wrong day is one of use with no numbers in it, as it ends before it could begin.
  assert.deepEqual(asked, [
    { from: iso(8, 9), to: iso(8, 9) },
    { from: iso(8, 9), to: iso(9) },
  ]);
});

void test("what was done in a short while after midnight counts with the day before", async () => {
  const { asked, counts, goesTo, startsAgain } = computer();
  await counts.turned(true);
  // The app ran on past midnight and closed before it looked again. It opens two days later.
  goesTo(3);
  await startsAgain().look();
  assert.deepEqual(asked, [{ from: iso(0, 15), to: iso(3) }]);
});
