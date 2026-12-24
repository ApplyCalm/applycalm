// What a phone's call may still do once the person removed the phone, or turned Phone access off.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkStill, phoneAsker, queueOf, THE_PAGE } from "../../src/main/asker.ts";
import { checkedHandler } from "../../src/main/checked-handler.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { ApplicationIdSchema } from "../../src/shared/job.ts";

const GONE = /not allowed any more/;

void test("the page may send a form of any tab, and a phone of none until its seat says so", () => {
  assert.equal(THE_PAGE.holds(3), true);
  assert.equal(phoneAsker(() => true, 1).holds(3), false);
});

void test("a phone's step that waits its turn does not begin once the phone is removed", async () => {
  const queue = oneAtATime();
  const [began, saving] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  let allowed = true;
  const ran: string[] = [];
  const step = (name: string) => async () => {
    ran.push(name);
    began.resolve();
    await saving.promise;
    return name;
  };
  const phones = queueOf(
    queue,
    phoneAsker(() => allowed, 1),
  );
  const first = phones.inTurn(step("the phone's first"));
  const second = phones.inTurn(step("the phone's second"));
  const pages = queueOf(queue, THE_PAGE).inTurn(step("the page's"));
  await began.promise;
  allowed = false;
  saving.resolve();
  await assert.rejects(second, GONE);
  // The one that had begun ends, and the page's own step still runs.
  assert.deepEqual(await Promise.all([first, pages]), ["the phone's first", "the page's"]);
  assert.deepEqual(ran, ["the phone's first", "the page's"]);
});

void test("a phone hears of a failure that the desktop shows too, but not of its own removal there", () => {
  const shown: unknown[] = [];
  const report = (error: unknown) => shown.push(error);
  const phone = phoneAsker(() => false, 1);
  const full = new Error("The disk is full");
  assert.throws(() => phone.failed(report)(full), full);
  assert.deepEqual(shown, [full]);
  let gone: unknown;
  try {
    checkStill(phone);
  } catch (error) {
    gone = error;
  }
  assert.throws(() => phone.failed(report)(gone), GONE);
  assert.deepEqual(shown, [full]);
  // The page's own failure is shown there, and nobody else waits for it.
  THE_PAGE.failed(report)(full);
  assert.deepEqual(shown, [full, full]);
});

void test("a handler hears who asks, and takes the page for the one when nobody else is named", async () => {
  const phone = phoneAsker(() => true, 1);
  const handler = checkedHandler(ApplicationIdSchema, (_id, asker) => asker);
  assert.equal(await handler(true, "1"), THE_PAGE);
  assert.equal(await handler(true, "1", phone), phone);
  await assert.rejects(handler(true, "../1", phone));
});
