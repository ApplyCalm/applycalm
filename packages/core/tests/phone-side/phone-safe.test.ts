import assert from "node:assert/strict";
import { test } from "node:test";
import { HERE, until } from "./test-computer.ts";
import {
  LIMIT,
  NAME,
  ROW,
  needs,
  phoneWith,
  here,
  connection,
  failure,
  allow,
  paired,
  type Here,
} from "./phone-here.ts";

void test("a phone whose safe refuses to keep the computer says so and stays unpaired", LIMIT, () =>
  here(async (at) => {
    const { link, computer, box } = at;
    link.pair(computer.invite(), NAME);
    const guest = await computer.guest();
    await until(() => guest.heard.length > 0);
    box.fault = new Error("The safe is locked.");
    await guest.end.allow(computer.place);
    assert.equal(await failure(link), "notSaved");
    assert.equal(box.text, null);
    await until(() => guest.gone);
    link.stopPairing();
    assert.deepEqual(link.view(), { state: "alone", removed: false });
    link.pair(computer.invite(), NAME);
    await allow(at, await computer.guest(2));
    await connection(link, "open");
  }),
);

/** A phone the computer allowed, whose safe has not kept the computer yet. */
async function saving(at: Here) {
  const { promise, resolve } = Promise.withResolvers<void>();
  at.box.slow = promise;
  at.link.pair(at.computer.invite(), NAME);
  const guest = await at.computer.guest();
  await allow(at, guest);
  await guest.end.send(needs(ROW));
  // The list came after the phone was allowed, and starts a second wait for what comes next.
  await until(() => at.clock.asked === 4);
  return { guest, saved: resolve };
}

void test("a phone is paired once its safe holds the computer, and not before", LIMIT, () =>
  here(async (at) => {
    const { saved } = await saving(at);
    assert.equal(at.link.view().state, "pairing");
    saved();
    await connection(at.link, "open");
    const view = at.link.view();
    assert(view.state === "paired" && view.waiting?.length === 1);
  }),
);

void test("a person who leaves as the computer is being kept is not paired", LIMIT, () =>
  here(async (at) => {
    const { guest, saved } = await saving(at);
    at.link.stopPairing();
    saved();
    await until(() => guest.gone);
    assert.deepEqual(guest.heard.at(-1), { type: "unpair" });
    // A read waits behind the write and the forgetting.
    await at.link.start();
    assert.deepEqual(at.link.view(), { state: "alone", removed: false });
    assert.equal(at.box.text, null);
  }),
);

void test("an app that closes then waits until its safe has let the computer go", LIMIT, () =>
  here(async (at) => {
    const { saved } = await saving(at);
    at.link.stopPairing();
    let removing = false;
    const release = Promise.withResolvers<void>();
    at.box.removing = () => {
      removing = true;
      return release.promise;
    };
    let done = false;
    const settled = at.link.settled().finally(() => {
      done = true;
    });
    saved();
    await until(() => removing);
    try {
      assert.notEqual(at.box.text, null);
      assert.equal(done, false);
    } finally {
      release.resolve();
    }
    await settled;
    assert.equal(at.box.text, null);
  }),
);

void test("a phone that cannot forget a computer it left shows it, to forget it again", LIMIT, () =>
  here(async (at) => {
    const { guest, saved } = await saving(at);
    at.box.refuses = 1;
    at.link.stopPairing();
    saved();
    await until(() => guest.gone);
    await connection(at.link, "calling");
    await at.link.forget();
    assert.deepEqual(at.link.view(), { state: "alone", removed: false });
    assert.equal(at.box.text, null);
  }),
);

void test("a phone started again connects with the key it had", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    at.link.back();
    await until(() => guest.gone);
    const again = phoneWith(at.box, at.clock);
    await again.start();
    const back = await at.computer.guest(2);
    assert.deepEqual(back.key, guest.key);
    assert.deepEqual(back.heard, []);
    await back.end.allow(at.computer.place);
    await connection(again, "open");
    again.back();
  }),
);

void test("the phone keeps what the computer calls itself, and shows it", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const nameNow = () => {
      const view = at.link.view();
      return view.state === "paired" ? view.name : undefined;
    };
    assert.equal(nameNow(), undefined);
    await guest.end.allow({ ...at.computer.place, name: "Studio" });
    await until(() => nameNow() === "Studio");
    await until(() => /"name":"Studio"/.test(at.box.text ?? ""));
    // A computer that says no name has not changed it.
    await guest.end.allow({ hosts: [HERE, "192.168.1.20"], port: at.computer.place.port });
    await until(() => /192\.168\.1\.20/.test(at.box.text ?? ""));
    assert.equal(nameNow(), "Studio");
  }),
);

void test("a forgotten computer is gone from the phone, and nothing calls it", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    at.box.fault = new Error("The safe is locked.");
    await assert.rejects(at.link.forget());
    assert.equal(at.link.view().state, "paired");
    // The phone still has its computer, and calls it again.
    await until(() => guest.gone);
    const back = await at.computer.guest(2);
    await back.end.allow(at.computer.place);
    await connection(at.link, "open");
    await at.link.forget();
    assert.deepEqual(at.link.view(), { state: "alone", removed: false });
    assert.equal(at.box.text, null);
    await until(() => back.gone);
    at.link.front();
    assert.deepEqual(at.clock.waiting, []);
  }),
);

void test("a second Forget while the safe refuses leaves the phone with its computer", LIMIT, () =>
  here(async (at) => {
    const { box, link, computer } = at;
    await paired(at);
    box.refuses = 2;
    const both = await Promise.allSettled([link.forget(), link.forget()]);
    assert.deepEqual(
      both.map(({ status }) => status),
      ["rejected", "rejected"],
    );
    const back = await until(() => {
      const last = computer.guests.at(-1);
      return computer.guests.length > 1 && last?.gone === false ? last : undefined;
    });
    // It has its computer, so it hangs up when the app leaves the front.
    link.back();
    await until(() => back.gone);
  }),
);

void test("a computer forgotten while its new address is being kept stays forgotten", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const { promise, resolve } = Promise.withResolvers<void>();
    at.box.slow = promise;
    const { asked } = at.clock;
    await guest.end.allow({ hosts: [HERE, "192.168.1.20"], port: at.computer.place.port });
    await until(() => at.clock.asked > asked);
    const forgotten = at.link.forget();
    resolve();
    await forgotten;
    assert.equal(at.box.text, null);
    assert.deepEqual(at.link.view(), { state: "alone", removed: false });
  }),
);

void test("a phone removed while its safe refuses a new address can pair again", LIMIT, () =>
  here(async (at) => {
    const { box, clock, computer, link } = at;
    const guest = await paired(at);
    const { promise, resolve } = Promise.withResolvers<void>();
    box.slow = promise;
    box.fault = new Error("The safe is locked.");
    await guest.end.allow({ hosts: [HERE, "192.168.1.20"], port: computer.place.port });
    await guest.end.answerPairing({ type: "pair", state: "refused" });
    await until(() => link.view().state === "alone");
    resolve();
    await until(() => box.text === null);
    link.pair(computer.invite(), NAME);
    const again = await computer.guest(2);
    await until(() => again.heard.length > 0);
    const { asked } = clock;
    await again.end.answerPairing({ type: "pair", state: "waiting", digits: "042917" });
    await until(() => clock.asked > asked);
    assert.deepEqual(link.view(), { state: "pairing", digits: "042917" });
  }),
);

void test("a safe that cannot be read is told, and the person can start over", LIMIT, () =>
  here(async ({ box, clock }) => {
    box.text = "damaged";
    const link = phoneWith(box, clock);
    await link.start();
    assert.deepEqual(link.view(), { state: "unreadable" });
    await link.forget();
    assert.deepEqual(link.view(), { state: "alone", removed: false });
  }),
);
