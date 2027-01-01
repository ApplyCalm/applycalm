// What keeps the lock screen of a phone up to date while its app is closed, on the desk of the
// notifications: the same workspace, server and way to the phone, and a clock the test moves.
import assert from "node:assert/strict";
import { contentOf } from "@applycalm/core/phone-link/lock-screen";
import { wordsFrom } from "@applycalm/core/phone-link/lock-screen-texts";
import type { NoticesWay } from "@applycalm/core/phone-link/notices";
import { PhoneLockScreens } from "../../src/main/phone-lock-screens.ts";
import { PhoneNeeds } from "../../src/main/phone-needs.ts";
import { passerToLockScreen } from "../../src/main/server-notices.ts";
import { handedAs, standsAs } from "../lock-screen-handed.ts";
import { type Desk, phoneOf } from "./phone-notices-desk.ts";

interface Wait {
  readonly run: () => void;
  readonly ms: number;
}

/** The lock screens of `desk`, with the phones whose app is open and the time the test lets pass. */
export function lockScreensOn(desk: Desk) {
  const { workspace, waits, notices, at } = desk;
  const failures: unknown[] = [];
  const state = {
    /** The phones whose app is open. */
    here: new Set<number>(),
    turnedOff: false,
    /** Phone access is up by now. */
    served: true,
    /** How many times the applications were read, and what the next reading waits for. */
    read: 0,
    slow: Promise.resolve(),
    failures,
  };
  let waiting: Wait[] = [];
  const needs = new PhoneNeeds({
    workspace,
    waits,
    line: async () => undefined,
    tabLocked: () => false,
  });
  const phones = {
    needs: async () => {
      const { slow } = state;
      state.read += 1;
      needs.forget();
      const now = await needs.look();
      await slow;
      return now;
    },
    isHere: (phone: number) => state.here.has(phone),
    turnedOff: () => state.turnedOff,
  };
  const lockScreens = new PhoneLockScreens({
    notices,
    server: passerToLockScreen(at),
    phones: () => (state.served ? phones : undefined),
    after: (run, ms) => waiting.push({ run, ms }),
    failed: (error) => state.failures.push(error),
  });
  /** Lets every wait pass, and gives how long each was. */
  const pass = async () => {
    const over = waiting;
    waiting = [];
    for (const { run } of over) run();
    await lockScreens.idle();
    return over.map(({ ms }) => ms);
  };
  /** Lets the wait that came first pass alone, and gives how long it was. */
  const passOne = async () => {
    const first = waiting.shift() ?? assert.fail("Nothing waits");
    first.run();
    await lockScreens.idle();
    return first.ms;
  };
  const changed = async () => {
    lockScreens.changed();
    await lockScreens.idle();
  };
  /** What the phone's app itself would show now, with the words and the looks it handed over. */
  const drawn = async () => {
    const { texts, looks } = handedAs("any");
    return JSON.stringify({ ...contentOf(await phones.needs(), wordsFrom("en", texts)), ...looks });
  };
  return { state, lockScreens, changed, pass, passOne, drawn };
}

/** A phone past its first notification, with `status` on its lock screen and its app open. */
export async function showing(desk: Desk, status = "status-1") {
  const phone = await phoneOf(desk, "Rana’s phone");
  /** Puts another status there, as a phone does once the one before is gone. */
  const shows = async (next: string) => {
    await phone.says({ lockScreen: standsAs(next) });
    const way: NoticesWay = { ...phone.way, lockScreen: handedAs(next) };
    const { reached } = await desk.notices.set(way, phone.asker);
    assert.ok(reached);
  };
  await shows(status);
  desk.server.notices.length = 0;
  return { ...phone, shows };
}
