// The phone says that it keeps this computer's address on Tailscale, which the computer's Settings
// waits for. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST_CALLS } from "../../src/phone-link/messages.ts";
import { Calls } from "../../src/phone-side/calls.ts";
import { KeptComputer } from "../../src/phone-side/kept.ts";
import {
  callsOf,
  callTo,
  connection,
  type Here,
  here,
  LIMIT,
  NAME,
  paired,
  refuse,
} from "./phone-here.ts";
import { TestClock } from "./test-clock.ts";
import { HERE, until } from "./test-computer.ts";

/** An address of Tailscale's that no computer has, and the one of another account. */
const [THERE, ELSEWHERE] = ["100.64.0.9", "100.64.0.77"] as const;
const calls = [...FIRST_CALLS, "confirmPlace"];
/** What a computer with Tailscale on says of itself. */
const withTailscale = ({ computer }: Here) => ({
  hosts: [HERE, THERE],
  port: computer.place.port,
  calls,
});

/** Goes through one call and its answer, so what the phone says by itself has come before it. */
async function asked({ link }: Here, guest: Awaited<ReturnType<typeof paired>>): Promise<void> {
  const answered = link.ask("getJob", "7");
  await refuse(guest, await callTo(guest, "getJob"));
  await answered;
}

void test("a phone says what it keeps once its safe has it, and on each connection", LIMIT, () =>
  here(async (at) => {
    const { link, computer, box } = at;
    const safe = Promise.withResolvers<void>();
    box.slow = safe.promise;
    link.pair(computer.invite(), NAME);
    const guest = await computer.guest();
    await until(() => guest.heard.length > 0);
    await guest.end.allow(withTailscale(at));
    await guest.end.send({ type: "needsYou", waiting: [] });
    await until(() => at.clock.asked === 4);
    assert.deepEqual(callsOf(guest, "confirmPlace"), [], "The safe does not have it yet");
    safe.resolve();
    const { input } = await callTo(guest, "confirmPlace");
    assert.deepEqual(input, { hosts: [HERE, THERE], port: computer.place.port });
    assert.deepEqual((await new KeptComputer(box).read())?.hosts, [HERE, THERE]);

    link.back();
    link.front();
    const again = await computer.guest(2);
    // Tailscale is off there now, and the phone keeps the address it had.
    await again.end.allow({ ...computer.place, calls });
    assert.deepEqual((await callTo(again, "confirmPlace")).input, {
      hosts: [HERE, THERE],
      port: computer.place.port,
    });
  }),
);

void test("a phone says the place that its safe has, and not one it heard of since", LIMIT, () =>
  here(async (at) => {
    const { link, computer, box } = at;
    await paired(at);
    link.back();
    link.front();
    const guest = await computer.guest(2);
    const [first, second] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    box.slow = first.promise;
    await guest.end.allow(withTailscale(at));
    await connection(link, "open");
    await guest.end.allow({ ...withTailscale(at), hosts: [HERE, ELSEWHERE] });
    await asked(at, guest);
    box.slow = second.promise;
    first.resolve();
    const { port } = computer.place;
    assert.deepEqual((await callTo(guest, "confirmPlace")).input, { hosts: [HERE, THERE], port });
    second.resolve();
    const { input } = await callTo(guest, "confirmPlace", 2);
    assert.deepEqual(input, { hosts: [HERE, ELSEWHERE], port });
  }),
);

void test("a phone says nothing of a place that its safe refused, until it has it", LIMIT, () =>
  here(async (at) => {
    const { link, computer, box } = at;
    await paired(at);
    link.back();
    link.front();
    const guest = await computer.guest(2);
    box.fault = new Error("The safe is locked.");
    await guest.end.allow(withTailscale(at));
    await connection(link, "open");
    await until(() => box.fault === undefined);
    await asked(at, guest);
    assert.deepEqual(callsOf(guest, "confirmPlace"), []);
    link.back();
    link.front();
    const again = await computer.guest(3);
    await again.end.allow(withTailscale(at));
    await callTo(again, "confirmPlace");
  }),
);

void test("a phone says it to no computer from before, and none without Tailscale", LIMIT, () =>
  here(async (at) => {
    const { link, computer } = at;
    const first = await paired(at);
    await asked(at, first);
    assert.deepEqual(callsOf(first, "confirmPlace"), []);
    for (const [count, said] of [
      [2, { ...withTailscale(at), hosts: [HERE], calls }],
      [3, { ...withTailscale(at), calls: FIRST_CALLS }],
    ] as const) {
      link.back();
      link.front();
      const guest = await computer.guest(count);
      await guest.end.allow(said);
      await connection(link, "open");
      await asked(at, guest);
      assert.deepEqual(callsOf(guest, "confirmPlace"), []);
    }
  }),
);

void test("the person waits for no answer to it", () => {
  const waiting = new Calls(new TestClock());
  void waiting.make(async () => undefined, "confirmPlace", { hosts: [THERE], port: 23_456 });
  assert.equal(waiting.waits, false);
  void waiting.make(async () => undefined, "getJob", "7");
  assert.equal(waiting.waits, true);
});
