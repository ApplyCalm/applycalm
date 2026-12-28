// One search for jobs on the phone: its ticks, each press once, and a press whose answer was lost,
// which is asked about before it can be made again. The test plays the computer. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { canPress } from "../../src/finds/open-look.ts";
import type { LookPress } from "../../src/finds/told.ts";
import { LIMIT } from "../link/phone-here.ts";
import { callsOf, callTo, refuse } from "../jobs/open-here.ts";
import { until } from "../link/test-computer.ts";
import { AGENT, answers, changed, comesBack, job, look, openedLook } from "./look-here.ts";

const TWO = look([job("1"), job("2")]);
const START: LookPress = {
  kind: "start",
  yes: {
    jobs: [
      { job: "1", cv: "4" },
      { job: "2", cv: "5" },
    ],
    adjust: true,
    goOn: false,
    to: AGENT,
  },
};

void test("the one yes goes once, with each CV and the agent the person was told", LIMIT, () =>
  openedLook(TWO, async ({ guest, open, shown }) => {
    open.tick("1");
    open.tick("2");
    const starts = open.press(START);
    assert.equal(open.shown().sending, "start");
    await open.press(START);
    const input = await answers(guest, ["startChosen", 1], { kind: "started", count: 2 });
    await starts;
    assert.deepEqual(input, {
      search: "2",
      jobs: [
        { job: "1", cv: "4" },
        { job: "2", cv: "5" },
      ],
      adjust: true,
      goOn: false,
      to: AGENT,
    });
    assert.deepEqual(open.shown().told, { kind: "started", count: 2 });
    const has = [
      job("1", { application: "8", came: "inProgress" }),
      job("2", { application: "9" }),
    ];
    await answers(guest, ["getLook", 2], look(has));
    await shown(({ ticks }) => ticks.length === 0);
    assert.equal(callsOf(guest, "startChosen").length, 1);
  }),
);

void test("a yes whose answer was lost waits for the search, which tells what started", LIMIT, () =>
  openedLook(TWO, async ({ at, guest, open, shown }) => {
    open.tick("1");
    open.tick("2");
    const starts = open.press(START);
    await callTo(guest, "startChosen");
    const again = await comesBack(at);
    await starts;
    assert.deepEqual(open.shown().told, { kind: "lost" });
    assert.equal(canPress(open.shown()), false);
    await open.press(START);
    assert.equal(callsOf(again, "startChosen").length, 0);
    await answers(again, ["getLook", 1], look([job("1", { application: "8" }), job("2")]));
    const now = await shown(({ told }) => told?.kind !== "lost");
    assert.deepEqual(now.told, { kind: "started", count: 1 });
    // The one that did not start stays ticked, and can go now.
    assert.deepEqual(
      now.ticks.map(({ id }) => id),
      ["2"],
    );
    assert.equal(canPress(now), true);
  }),
);

void test(
  "the next tick ends what was said of the last yes, so a second one starts anew",
  LIMIT,
  () =>
    openedLook(look([job("1"), job("2"), job("3")]), async ({ guest, open, shown }) => {
      open.tick("1");
      const starts = open.press(START);
      await answers(guest, ["startChosen", 1], { kind: "started", count: 1 });
      await starts;
      await answers(guest, ["getLook", 2], look([job("1", { application: "8" }), job("3")]));
      await shown(({ ticks }) => ticks.length === 0);
      open.tick("3");
      assert.deepEqual([open.shown().told, open.shown().ticks.length], [undefined, 1]);
    }),
);

void test("a yes that never came can be given again", LIMIT, () =>
  openedLook(TWO, async ({ at, guest, open, shown }) => {
    open.tick("1");
    const starts = open.press(START);
    await callTo(guest, "startChosen");
    const again = await comesBack(at);
    await starts;
    await answers(again, ["getLook", 1], TWO);
    const now = await shown(({ told }) => told?.kind === "notArrived");
    assert.deepEqual([now.ticks.length, canPress(now)], [1, true]);
  }),
);

void test("the computer says why a yes started nothing or not all", LIMIT, () =>
  openedLook(TWO, async ({ guest, open, shown }) => {
    for (const [at, value] of [{ kind: "agentChanged", count: 1 }, { kind: "cvGone" }].entries()) {
      const starts = open.press(START);
      await answers(guest, ["startChosen", at + 1], value);
      await starts;
      assert.deepEqual(open.shown().told, value);
      await answers(guest, ["getLook", at + 2], TWO);
      await shown(({ told }) => told !== undefined);
    }
    const starts = open.press(START);
    await refuse(guest, await callTo(guest, "startChosen", 3));
    await starts;
    assert.deepEqual(open.shown().told, { kind: "notTaken" });
  }),
);

void test("a no goes to Left out with the way back, and takes the tick off", LIMIT, () =>
  openedLook(TWO, async ({ guest, open, shown }) => {
    open.tick("1");
    const no = { kind: "no", job: "1", title: "Map editor 1" } as const;
    const says = open.press({ ...no, no: true });
    assert.deepEqual(await answers(guest, ["sayNo", 1]), { search: "2", job: "1", no: true });
    await says;
    const saidNo = job("1", { no: true, group: "out", why: { kind: "saidNo", what: "" } });
    await answers(guest, ["getLook", 2], look([job("2"), saidNo]));
    const now = await shown(({ ticks }) => ticks.length === 0);
    assert.deepEqual(now.told, { kind: "saidNo", job: "1", title: "Map editor 1" });
    // A no is no tick that a filter took.
    assert.equal(now.tickGone, 0);
    const back = open.press({ ...no, no: false });
    assert.deepEqual(await answers(guest, ["sayNo", 2]), { search: "2", job: "1", no: false });
    await back;
    assert.equal(open.shown().told, undefined);
  }),
);

void test(
  "a lost Look again is known by what the search does or by when it was looked at",
  LIMIT,
  () =>
    openedLook(TWO, async ({ at, guest, open, shown }) => {
      const presses = open.press({ kind: "again" });
      await callTo(guest, "lookAgain");
      const second = await comesBack(at);
      await presses;
      await answers(second, ["getLook", 1], look(TWO.jobs, { now: "reading", at: 1, of: 1 }));
      assert.equal((await shown(({ old }) => !old)).told, undefined);
      const stops = open.press({ kind: "stop" });
      await callTo(second, "stopLook");
      const third = await comesBack(at, 3);
      await stops;
      await answers(third, ["getLook", 1], look(TWO.jobs, { now: "reading", at: 1, of: 1 }));
      await shown(({ told }) => told?.kind === "notArrived");
    }),
);

void test("the search at work elsewhere is named, and this one's own shows by itself", LIMIT, () =>
  openedLook(TWO, async ({ guest, open }) => {
    const other = open.press({ kind: "again" });
    await answers(guest, ["lookAgain", 1], { kind: "busy", search: "7" });
    await other;
    assert.deepEqual(open.shown().told, { kind: "busy", search: "7" });
    await answers(guest, ["getLook", 2], TWO);
    const own = open.press({ kind: "again" });
    await answers(guest, ["lookAgain", 2], { kind: "busy", search: "2" });
    await own;
    assert.equal(open.shown().told, undefined);
  }),
);

void test(
  "a change of a search is read, and a tick its job lost to a filter is counted",
  LIMIT,
  () =>
    openedLook(TWO, async ({ guest, open, shown }) => {
      open.tick("1");
      await guest.end.send(changed(1));
      const why = { kind: "requires", what: "German" } as const;
      await answers(guest, ["getLook", 2], look([job("2"), job("1", { group: "out", why })]));
      const now = await shown(({ tickGone }) => tickGone === 1);
      assert.deepEqual(now.ticks, []);
      // One ticked inside Left out stays.
      open.tick("1");
      await guest.end.send(changed(2));
      await answers(guest, ["getLook", 3], look([job("2"), job("1", { group: "out", why })]));
      await until(() => callsOf(guest, "getLook").length === 3);
      assert.equal(open.shown().ticks.length, 1);

      await guest.end.send(changed(2));
    }),
);

void test(
  "the list counts as seen once, when it is before the person and no look is at work",
  LIMIT,
  () =>
    openedLook(
      look(TWO.jobs, { now: "reading", endedAt: null }),
      async ({ guest, open, shown }) => {
        open.inView(true);
        assert.equal(callsOf(guest, "seeLook").length, 0);
        await guest.end.send(changed(1));
        await answers(guest, ["getLook", 2], TWO);
        assert.deepEqual(await answers(guest, ["seeLook", 1]), { search: "2", ended: TWO.endedAt });
        await guest.end.send(changed(2));
        await answers(guest, ["getLook", 3], TWO);
        await shown(({ look: now }) => now?.now === "ended");
        open.inView(false);
        open.inView(true);
        assert.equal(callsOf(guest, "seeLook").length, 1);
      },
    ),
);

void test("a search that is gone says so and keeps no tick", LIMIT, () =>
  openedLook(TWO, async ({ guest, open, shown }) => {
    open.tick("1");
    open.look();
    await answers(guest, ["getLook", 2], null);
    const now = await shown(({ trouble }) => trouble === "gone");
    assert.deepEqual([now.look, now.ticks], [undefined, []]);
  }),
);
