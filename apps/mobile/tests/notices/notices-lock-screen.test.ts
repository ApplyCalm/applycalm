// What the phone hands over for the status on its lock screen, which goes on while its app is closed.
// Made-up data only (AGENTS.md, rule 8).
import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { NoticesWay } from "@applycalm/core/phone-link/notices";
import { Schema } from "effect";
import { LIMIT, needs, ROW } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { textsIn } from "../lock-screen/texts-in.ts";
import { answers } from "../finds/look-here.ts";
import { lockScreenOf, returns, takes, turnedOn } from "./notices-here.ts";

const STATUS_TOKEN = "ef".repeat(32);
const wayIn = Schema.decodeUnknownSync(NoticesWay);

void test(
  "the computer gets what it needs to keep the lock screen up to date, while one stands",
  LIMIT,
  () =>
    turnedOn(async (now, guest) => {
      const { screen } = now;
      await guest.end.send(needs(ROW));
      // It stands there before Apple gave it an address.
      equal(wayIn(await takes(guest, true, 2)).lockScreen, undefined);
      screen.gets(STATUS_TOKEN);
      const { lockScreen } = wayIn(await takes(guest, true, 3));
      const { looks } = screen;
      deepEqual(lockScreen, { status: "status-1", looks, texts: textsIn("ar") });
      const status = { status: "status-1", card: "AtWork", token: STATUS_TOKEN };
      deepEqual(lockScreenOf(now), status);
      await guest.end.send(needs());
      equal(wayIn(await takes(guest, true, 4)).lockScreen, undefined);
      equal(lockScreenOf(now), null);
    }),
);

void test(
  "a status the computer took off while the app was closed comes again for the same application",
  LIMIT,
  () =>
    turnedOn(async (now, guest) => {
      const { screen } = now;
      await guest.end.send(needs(ROW));
      await takes(guest, true, 2);
      screen.gets(STATUS_TOKEN);
      await takes(guest, true, 3);
      screen.shown = undefined;
      const again = await returns(now);
      await again.end.send(needs(ROW));
      await answers(again, ["setNotices", 1], { reached: true, tookOff: "status-1" });
      await until(() => screen.started === 2);
    }),
);

void test(
  "an app that starts without its computer leaves the lock screen as it is known",
  LIMIT,
  () =>
    turnedOn(async (now, guest) => {
      const { screen, notices } = now;
      await guest.end.send(needs(ROW));
      await takes(guest, true, 2);
      screen.gets(STATUS_TOKEN);
      await takes(guest, true, 3);
      await notices.settled();
      guest.end.end();
      const { calls } = now;
      await now.restarts();
      await until(() => now.calls > calls);
      await now.notices.settled();
      equal(lockScreenOf(now)?.token, STATUS_TOKEN);
    }),
);
