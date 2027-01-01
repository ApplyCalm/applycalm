// The list of every application on the phone, which it asks for only while the person looks at it.
// The test plays the computer.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhoneApplications } from "../../src/phone-link/applications.ts";
import { FIRST_CALLS } from "../../src/phone-link/messages.ts";
import { CALL_MS } from "../../src/phone-side/calls.ts";
import { ApplicationList, REST_MS } from "../../src/phone-side/application-list.ts";
import { connection, type Here, here, LIMIT, NAME, needs, ROW } from "./phone-here.ts";
import { type Guest, until } from "./test-computer.ts";
import { callsOf, callTo, refuse } from "./open-here.ts";

type Row = PhoneApplications["applications"][number];
const row = (application: string, day: number): Row => ({
  application,
  company: "Harbour Lane Books",
  role: "Shop manager",
  status: "applied",
  changedAt: `2026-12-${day}T09:00:00.000Z`,
});
const CALLS = [...FIRST_CALLS, "listApplications"];
const CALL = "listApplications";

async function withList(at: Here, calls: readonly string[] = CALLS) {
  at.link.pair(at.computer.invite(), NAME);
  const guest = await at.computer.guest();
  await until(() => guest.heard.length > 0);
  await guest.end.allow({ ...at.computer.place, calls });
  await connection(at.link, "open");
  return { guest, list: new ApplicationList(at.link, at.clock) };
}

const answer = async (guest: Guest, count: number, rows: readonly Row[], more = false) =>
  guest.end.send({
    type: "answer",
    id: (await callTo(guest, CALL, count)).id,
    done: true,
    value: { applications: rows, total: 2, more },
  });
const numbers = (list: ApplicationList) => list.shown().rows?.map(({ application }) => application);
const rests = ({ clock }: Here) => clock.waiting.some(({ ms }) => ms === REST_MS);

void test("the list comes whole in its parts, and only once the person looks", LIMIT, () =>
  here(async (at) => {
    const { guest, list } = await withList(at);
    assert.deepEqual(list.shown(), { rows: undefined, trouble: undefined });
    assert.equal(callsOf(guest, CALL).length, 0);
    list.watched(true);
    assert.deepEqual((await callTo(guest, CALL)).input, { after: null });
    await answer(guest, 1, [row("3", 25)], true);
    assert.deepEqual((await callTo(guest, CALL, 2)).input, {
      after: { application: "3", changedAt: row("3", 25).changedAt },
    });
    assert.equal(numbers(list), undefined);
    await answer(guest, 2, [row("2", 24)]);
    await until(() => numbers(list)?.join() === "3,2");
  }),
);

void test(
  "an empty list is not shown as the answer while the person's next try is read",
  LIMIT,
  () =>
    here(async (at) => {
      const { guest, list } = await withList(at);
      list.watched(true);
      await answer(guest, 1, []);
      await until(() => list.shown().rows?.length === 0 && rests(at));
      await guest.end.send({ type: "jobChanged", application: "2" });
      at.clock.pass(REST_MS);
      await refuse(guest, await callTo(guest, CALL, 2));
      await until(() => list.shown().trouble === "failed");
      list.again();
      assert.deepEqual(list.shown(), { rows: undefined, trouble: undefined });
      await answer(guest, 3, [row("2", 24)]);
      await until(() => numbers(list)?.join() === "2");
    }),
);

void test("news is read once, after a rest, and the same list said again is no news", LIMIT, () =>
  here(async (at) => {
    const { guest, list } = await withList(at);
    const repeat = async () => {
      const delivered = Promise.withResolvers<void>();
      const leave = at.link.onMessage((message) => {
        if (message.type === "needsYou") delivered.resolve();
      });
      await guest.end.send(needs(ROW));
      await delivered.promise;
      leave();
    };
    await repeat();
    list.watched(true);
    await answer(guest, 1, [row("3", 25), row("2", 24)]);
    await until(() => numbers(list) !== undefined && rests(at));
    await repeat();
    at.clock.pass(REST_MS);
    assert.equal(
      at.clock.waiting.some(({ ms }) => ms === CALL_MS),
      false,
    );
    assert.equal(callsOf(guest, CALL).length, 1);
    await guest.end.send({ type: "jobChanged", application: "2" });
    await answer(guest, 2, [row("2", 26), row("3", 25)]);
    await until(() => numbers(list)?.join() === "2,3" && rests(at));
    await guest.end.send({ type: "jobChanged", application: "3" });
    await guest.end.send(needs());
    await until(() => {
      const view = at.link.view();
      return view.state === "paired" && view.waiting?.length === 0;
    });
    assert.equal(callsOf(guest, CALL).length, 2);
    at.clock.pass(REST_MS);
    await callTo(guest, CALL, 3);
  }),
);

void test("a list that changed between its parts is read again", LIMIT, () =>
  here(async (at) => {
    const { guest, list } = await withList(at);
    list.watched(true);
    const first = row("3", 25);
    await answer(guest, 1, [first], true);
    assert.deepEqual((await callTo(guest, CALL, 2)).input, {
      after: { application: first.application, changedAt: first.changedAt },
    });
    await answer(guest, 2, []);
    await until(() => numbers(list)?.join() === "3" && rests(at));
    at.clock.pass(REST_MS);
    assert.deepEqual((await callTo(guest, CALL, 3)).input, { after: null });
    await answer(guest, 3, [row("2", 26), first]);
    await until(() => numbers(list)?.join() === "2,3");
  }),
);

void test("nothing is asked for while the person looks elsewhere", LIMIT, () =>
  here(async (at) => {
    const { guest, list } = await withList(at);
    list.watched(true);
    await answer(guest, 1, [row("3", 25), row("2", 24)]);
    await until(() => rests(at));
    list.watched(false);
    await guest.end.send({ type: "jobChanged", application: "2" });
    await guest.end.send(needs(ROW));
    await until(() => {
      const view = at.link.view();
      return view.state === "paired" && view.waiting?.length === 1;
    });
    at.clock.pass(REST_MS);
    assert.equal(callsOf(guest, CALL).length, 1);
    list.watched(true);
    await callTo(guest, CALL, 2);
  }),
);

void test("the person hears why there is no list, and can ask again at once", LIMIT, () =>
  here(async (at) => {
    const { guest, list } = await withList(at);
    list.watched(true);
    await refuse(guest, await callTo(guest, CALL));
    await until(() => list.shown().trouble === "failed");
    list.again();
    assert.equal(list.shown().trouble, undefined);
    await answer(guest, 2, [row("3", 25), row("2", 24)]);
    await until(() => numbers(list)?.length === 2);
    assert.equal(list.shown().trouble, undefined);
  }),
);

void test("a list that did not come anew stays, and says so until one comes", LIMIT, () =>
  here(async (at) => {
    const { guest, list } = await withList(at);
    list.watched(true);
    await answer(guest, 1, [row("3", 25), row("2", 24)]);
    await until(() => rests(at));
    await guest.end.send({ type: "jobChanged", application: "2" });
    at.clock.pass(REST_MS);
    await refuse(guest, await callTo(guest, CALL, 2));
    await until(() => list.shown().trouble === "failed" && rests(at));
    assert.equal(numbers(list)?.join(), "3,2");
    at.clock.pass(REST_MS);
    await answer(guest, 3, [row("2", 26), row("3", 25)]);
    await until(() => numbers(list)?.join() === "2,3");
    assert.equal(list.shown().trouble, undefined);
  }),
);

void test("a computer from before the list is not asked for it", LIMIT, () =>
  here(async (at) => {
    const { guest, list } = await withList(at, FIRST_CALLS);
    list.watched(true);
    await until(() => list.shown().trouble === "updateComputer");
    at.clock.pass(REST_MS);
    assert.equal(callsOf(guest, CALL).length, 0);
  }),
);

void test(
  "the list stays through a lost connection, is read anew after it and goes with the computer",
  LIMIT,
  () =>
    here(async (at) => {
      const { guest, list } = await withList(at);
      list.watched(true);
      await answer(guest, 1, [row("3", 25), row("2", 24)]);
      await until(() => numbers(list)?.length === 2);
      at.link.back();
      at.link.front();
      const again = await at.computer.guest(2);
      await again.end.allow({ ...at.computer.place, calls: CALLS });
      await callTo(again, CALL);
      assert.equal(numbers(list)?.length, 2);
      // The connection ends once more before the answer, and that is no failure to show.
      at.link.back();
      await until(() => !at.link.isOpen());
      assert.equal(list.shown().trouble, undefined);
      await at.link.forget();
      assert.deepEqual(list.shown(), { rows: undefined, trouble: undefined });
    }),
);

void test("an answer this app cannot read asks for an update of the app", LIMIT, () =>
  here(async (at) => {
    const { guest, list } = await withList(at);
    list.watched(true);
    const { id } = await callTo(guest, CALL);
    await guest.end.send({ type: "answer", id, done: true, value: { applications: [{}] } });
    await connection(at.link, "updatePhone");
  }),
);
