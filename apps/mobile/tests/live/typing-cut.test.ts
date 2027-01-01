// What the person reads of letters a lost connection took with it, until they typed again or read it
// on the page and left. The connection is the real one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Line, lineOf } from "../../src/live/line.ts";
import type { LivePage } from "../../src/live/live-page.ts";
import { START } from "../../src/live/typed.ts";
import {
  connection,
  LIMIT,
  nextCall,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import type { Guest } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import {
  hears,
  holds,
  names,
  onField,
  pictures,
  says,
  TAB,
  taps,
  type Watching,
} from "./page-here.ts";

/** The line the screen draws under the page, which it tells the page of as it does. */
function draws({ at, page }: Watching): Line | undefined {
  const around = { asks: false, held: false, working: false, review: false, late: false };
  const shown = page.shown();
  const drawn = shown.drawn !== undefined;
  const line = lineOf({ ...shown, ...around, drawn, ended: undefined, ready: at.link.isOpen() });
  page.drewLine(line);
  return line;
}

/** The person leaves the page's screen and opens it again. */
function leavesAndReturns(page: LivePage): void {
  page.watched(false);
  page.watched(true);
}

/** The connection ends with letters on their way to the page. */
async function loses({ guest, page, shown }: Watching): Promise<void> {
  page.types(`${START}Noor`);
  await hears(guest, "text");
  guest.end.end();
  await shown(({ old, told }) => old && told === "cut");
}

/** The phone's `count`th connection is open, and the computer named the application's tab. */
async function returns({ at }: Watching, count: number): Promise<Guest> {
  await nextCall(at.clock);
  const guest = await at.computer.guest(count);
  await guest.end.allow(at.computer.place);
  await connection(at.link, "open");
  await names(guest, 5, TAB);
  return guest;
}

void test("a person who put the phone away while it was cut off reads so on the page", LIMIT, () =>
  onField(async (now) => {
    const { page, shown } = now;
    await loses(now);
    page.watched(false);
    assert.equal(page.shown().told, undefined);
    const guest = await returns(now, 2);
    page.watched(true);
    await holds(guest, true);
    await shown(({ yours }) => yours);
    assert.equal(draws(now), "cut");
    // They read it with the page before them.
    leavesAndReturns(page);
    assert.equal(draws(now), undefined);
  }),
);

/** The computer keeps every phone off the tab for now, and says so in the line's place. */
const locks = (guest: Guest, yours: boolean) =>
  guest.end.send({ type: "control", tab: 5, yours, locked: "pointing" });

void test("missing letters are told again when another line stood in their place", LIMIT, () =>
  onField(async (now) => {
    const { page, shown } = now;
    await loses(now);
    const guest = await returns(now, 2);
    await locks(guest, false);
    await shown(({ locked }) => locked !== null);
    assert.equal(draws(now), "pointing");
    leavesAndReturns(page);
    await holds(guest, true);
    await shown(({ yours, locked }) => yours && locked === null);
    assert.equal(draws(now), "cut");
    leavesAndReturns(page);
    assert.notEqual(draws(now), "cut");
  }),
);

void test("letters lost with the page itself are told once the line is free", LIMIT, () =>
  onField(async (now) => {
    const { guest, page, shown } = now;
    page.types(`${START}Noor`);
    await hears(guest, "text");
    await locks(guest, false);
    await shown(({ told }) => told === "cut");
    assert.equal(draws(now), "pointing");
    leavesAndReturns(page);
    await holds(guest, false);
    await shown(({ locked }) => locked === null);
    assert.equal(draws(now), "cut");
  }),
);

void test("the line stays over a second lost connection, until the person types again", LIMIT, () =>
  onField(async (now) => {
    const { page, shown } = now;
    await loses(now);
    const second = await returns(now, 2);
    await hears(second, "watch");
    await pictures(now, second);
    assert.equal(page.shown().told, "cut");
    second.end.end();
    await shown(({ old }) => old);
    assert.equal(page.shown().told, "cut");
    const third = await returns(now, 3);
    await holds(third, true);
    await pictures(now, third, { number: 2 });
    await shown(({ yours, old }) => yours && !old);
    taps(now, 100, 500);
    await says(third, await hears(third, "tap"));
    await third.end.send({ type: "field", tab: 5, takesText: true });
    await shown(({ typing }) => typing !== undefined);
    page.types(`${START}Noor`);
    await says(third, await hears(third, "text"));
    assert.equal(page.shown().told, undefined);
    third.end.end();
    await shown(({ old }) => old);
    assert.equal(page.shown().told, undefined);
  }),
);
