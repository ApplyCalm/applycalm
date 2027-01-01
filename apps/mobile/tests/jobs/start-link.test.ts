// A link the person sends from the phone starts one application, or they hear why it did not. The
// test plays the computer.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { LinkStarted } from "@applycalm/core/phone-link/applications";
import { FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import { StartLink } from "../../src/jobs/start-link.ts";
import {
  connection,
  type Here,
  here,
  LIMIT,
  NAME,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { type Guest, until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { callsOf, callTo, refuse } from "../../../../packages/core/tests/phone-side/open-here.ts";

const LINK = "https://jobs.example.com/12?id=1&src=2";
const CALL = "startJob";

async function withSheet(at: Here, calls: readonly string[] = [...FIRST_CALLS, CALL]) {
  at.link.pair(at.computer.invite(), NAME);
  const guest = await at.computer.guest();
  await until(() => guest.heard.length > 0);
  await guest.end.allow({ ...at.computer.place, calls });
  await connection(at.link, "open");
  return { guest, start: new StartLink(at.link) };
}
const answer = async (guest: Guest, value: LinkStarted, count = 1) =>
  guest.end.send({ type: "answer", id: (await callTo(guest, CALL, count)).id, done: true, value });

void test("a link goes once and gives the application it started", LIMIT, () =>
  here(async (at) => {
    const { guest, start } = await withSheet(at);
    assert.deepEqual(start.shown(), { sending: false, told: undefined });
    const started = start.send(`  ${LINK}\n`);
    assert.deepEqual(start.shown(), { sending: true, told: undefined });
    assert.equal(await start.send(LINK), undefined);
    await answer(guest, { kind: "started", application: "9" });
    assert.equal(await started, "9");
    assert.deepEqual((await callTo(guest, CALL)).input, { sent: LINK });
    assert.equal(callsOf(guest, CALL).length, 1);
    assert.deepEqual(start.shown(), { sending: false, told: undefined });
  }),
);

void test("a link that has an application, and a text that is no link, start nothing", LIMIT, () =>
  here(async (at) => {
    const { guest, start } = await withSheet(at);
    const has = start.send(LINK);
    await answer(guest, { kind: "already", application: "4" });
    assert.equal(await has, undefined);
    assert.deepEqual(start.shown().told, { kind: "already", application: "4" });
    const none = start.send("Shop manager");
    assert.equal(start.shown().told, undefined);
    await answer(guest, { kind: "notLink" }, 2);
    assert.equal(await none, undefined);
    assert.deepEqual(start.shown().told, { kind: "notLink" });
    start.typed();
    assert.equal(start.shown().told, undefined);
  }),
);

void test("only a link is taken from what the person copied", LIMIT, () =>
  here(async (at) => {
    const { guest, start } = await withSheet(at);
    assert.equal(start.pasted("Rana Example, 12 Sample Street"), undefined);
    assert.deepEqual(start.shown(), { sending: false, told: { kind: "noLinkCopied" } });
    assert.equal(start.pasted(`This job: ${LINK}`), LINK);
    assert.deepEqual(start.shown(), { sending: false, told: undefined });
    const sent = start.send(LINK);
    assert.equal(start.pasted("https://jobs.example.com/13"), undefined);
    assert.deepEqual(start.shown(), { sending: true, told: undefined });
    await answer(guest, { kind: "started", application: "9" });
    assert.equal(await sent, "9");
    assert.equal(callsOf(guest, CALL).length, 1);
  }),
);

void test(
  "the person hears when the computer refused, or did not say whether it started",
  LIMIT,
  () =>
    here(async (at) => {
      const { guest, start } = await withSheet(at);
      const refused = start.send(LINK);
      await refuse(guest, await callTo(guest, CALL));
      await refused;
      assert.deepEqual(start.shown().told, { kind: "refused" });
      const lost = start.send(LINK);
      await callTo(guest, CALL, 2);
      at.link.back();
      assert.equal(await lost, undefined);
      assert.deepEqual(start.shown(), { sending: false, told: { kind: "unsure" } });
      // Nothing goes again by itself, and nothing goes without a connection.
      at.link.front();
      const again = await at.computer.guest(2);
      assert.equal(await start.send(LINK), undefined);
      await again.end.allow({ ...at.computer.place, calls: [CALL] });
      await connection(at.link, "open");
      assert.equal(callsOf(again, CALL).length, 0);
    }),
);

void test("a computer from before this call is not asked", LIMIT, () =>
  here(async (at) => {
    const { guest, start } = await withSheet(at, FIRST_CALLS);
    await start.send(LINK);
    assert.deepEqual(start.shown().told, { kind: "updateComputer" });
    assert.equal(callsOf(guest, CALL).length, 0);
  }),
);

void test("an answer this app cannot read asks for an update of the app", LIMIT, () =>
  here(async (at) => {
    const { guest, start } = await withSheet(at);
    const sent = start.send(LINK);
    const { id } = await callTo(guest, CALL);
    await guest.end.send({ type: "answer", id, done: true, value: { kind: "queued" } });
    await sent;
    await connection(at.link, "updatePhone");
    assert.deepEqual(start.shown().told, { kind: "unsure" });
  }),
);
