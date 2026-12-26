// The computer's time on the phone, and the name the computer has for it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import { callTo, refuse } from "../jobs/open-here.ts";
import { connection, here, LIMIT, NAME, paired } from "./phone-here.ts";
import { until } from "./test-computer.ts";

const NOON = Date.UTC(2026, 11, 25, 12);

void test("the computer's time runs on by the phone's steady count alone", LIMIT, () =>
  here(async (at) => {
    const { link, clock, computer } = at;
    clock.count = 5000;
    link.pair(computer.invite(), NAME);
    const guest = await computer.guest();
    await until(() => guest.heard.length > 0);
    assert.equal(link.computerNow(), undefined);
    await guest.end.allow({ ...computer.place, now: NOON });
    await connection(link, "open");
    assert.equal(link.computerNow(), NOON);
    clock.count += 90_000;
    assert.equal(link.computerNow(), NOON + 90_000);
  }),
);

void test("each connection brings the time anew, and one that says none leaves none", LIMIT, () =>
  here(async (at) => {
    const { link, clock, computer } = at;
    await paired(at);
    assert.equal(link.computerNow(), undefined);
    link.back();
    link.front();
    // The phone slept, and its count stood still meanwhile.
    clock.count += 1000;
    await (await computer.guest(2)).end.allow({ ...computer.place, now: NOON });
    await until(() => link.computerNow() === NOON);
    link.back();
    link.front();
    await (await computer.guest(3)).end.allow(computer.place);
    await until(() => link.computerNow() === undefined);
    await link.forget();
    assert.equal(link.computerNow(), undefined);
  }),
);

const nameOf = ({ link }: Parameters<Parameters<typeof here>[0]>[0]) => {
  const view = link.view();
  return view.state === "paired" ? view.phone : undefined;
};

void test(
  "the phone shows the name the computer has for it, and a new one once it took it",
  LIMIT,
  () =>
    here(async (at) => {
      const { link, computer } = at;
      await paired(at);
      assert.equal(nameOf(at), undefined);
      link.back();
      link.front();
      const guest = await computer.guest(2);
      const calls = [...FIRST_CALLS, "renamePhone"];
      await guest.end.allow({ ...computer.place, phone: "Old name", calls });
      await until(() => nameOf(at) === "Old name");

      const refused = link.rename("Kitchen phone");
      await refuse(guest, await callTo(guest, "renamePhone"));
      assert.deepEqual(await refused, { state: "refused" });
      assert.equal(nameOf(at), "Old name");

      const renamed = link.rename("Kitchen phone");
      const call = await callTo(guest, "renamePhone", 2);
      assert.deepEqual(call.input, { name: "Kitchen phone" });
      await guest.end.send({ type: "answer", id: call.id, done: true });
      assert.equal((await renamed).state, "done");
      assert.equal(nameOf(at), "Kitchen phone");
    }),
);
