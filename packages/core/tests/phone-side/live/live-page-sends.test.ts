// What a person reads of a form that went out on their Send it, when the computer gave no answer, or
// when its page went on to the next one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { connection, LIMIT, nextCall } from "../phone-here.ts";
import type { Guest } from "../test-computer.ts";
import { hears, holds, names, OTHER, pictures, TAB, type Watching, watching } from "./page-here.ts";

/** The person has the page, and pressed Send it for the form `4f0c`. */
async function sends(
  now: Watching,
): Promise<{ readonly id: number; readonly over: Promise<void> }> {
  const { guest, page, shown } = now;
  await holds(guest, true);
  await pictures(now, guest);
  await shown(({ yours }) => yours);
  const over = page.sendsForm("4f0c");
  const { id } = await hears(guest, "call");
  return { id, over };
}

async function connectsAgain({ at, page, shown }: Watching): Promise<Guest> {
  await nextCall(at.clock);
  const again = await at.computer.guest(2);
  await again.end.allow(at.computer.place);
  await connection(at.link, "open");
  await names(again, 5, TAB);
  await hears(again, "watch");
  await shown(({ tab }) => tab !== undefined);
  assert.equal(page.shown().asking, undefined);
  return again;
}

void test(
  "a Send it whose connection ends says that the form may be out, once more too",
  LIMIT,
  () =>
    watching(async (now) => {
      const { guest, page, shown } = now;
      await sends(now);
      guest.end.end();
      await shown(({ told }) => told === "maybeSent");
      const again = await connectsAgain(now);
      assert.equal(page.shown().told, "maybeSent");
      // The computer refuses a form that it let go already, which says nothing against that.
      const second = page.sendsForm("4f0c");
      const call = await hears(again, "call");
      await again.end.send({ type: "answer", id: call.id, done: false });
      await second;
      assert.equal(page.shown().told, "maybeSent");
      const other = page.sendsForm("5a1d");
      const last = await hears(again, "call", 2);
      await again.end.send({ type: "answer", id: last.id, done: false });
      await other;
      assert.equal(page.shown().told, "refused");
    }),
);

void test("Hand back on the page that Send it left says that the form went out", LIMIT, () =>
  watching(async (now) => {
    const { guest, page } = now;
    const { id, over } = await sends(now);
    await guest.end.send({ type: "answer", id, done: true });
    await over;
    const back = page.handBack();
    const call = await hears(guest, "call", 2);
    await guest.end.send({ type: "answer", id: call.id, done: true, value: "changed" });
    await back;
    assert.equal(page.shown().told, "formSent");
    // The next page is the one the person checks, and a change of that one is another matter.
    await pictures(now, guest, { number: 2, document: 2 });
    const later = page.handBack();
    const next = await hears(guest, "call", 3);
    await guest.end.send({ type: "answer", id: next.id, done: true, value: "changed" });
    await later;
    assert.equal(page.shown().told, "formChanged");
  }),
);

void test(
  "Take control leaves the word that a form may be out, which says what to check",
  LIMIT,
  () =>
    watching(async (now) => {
      const { guest, page, shown } = now;
      await sends(now);
      guest.end.end();
      await shown(({ told }) => told === "maybeSent");
      const again = await connectsAgain(now);
      const taken = page.takeControl();
      const call = await hears(again, "call");
      await holds(again, true);
      await again.end.send({ type: "answer", id: call.id, done: true });
      await taken;
      assert.deepEqual([page.shown().yours, page.shown().told], [true, "maybeSent"]);
    }),
);

void test("another tab with a document of the same number did not send that form", LIMIT, () =>
  watching(async (now) => {
    const { guest, page, shown } = now;
    const { id, over } = await sends(now);
    await guest.end.send({ type: "answer", id, done: true });
    await over;
    await names(guest, 6, TAB, OTHER);
    await shown(({ tab }) => tab?.id === 6);
    await holds(guest, true, 6);
    await pictures(now, guest, { number: 2, tab: 6 });
    await shown(({ yours, drawn }) => yours && drawn !== undefined);
    const back = page.handBack();
    const call = await hears(guest, "call", 2);
    await guest.end.send({ type: "answer", id: call.id, done: true, value: "changed" });
    await back;
    assert.equal(page.shown().told, "formChanged");
  }),
);
