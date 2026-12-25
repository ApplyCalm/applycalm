import assert from "node:assert/strict";
import { test } from "node:test";
import { Redacted } from "effect";
import { KeptComputer } from "../../src/link/kept.ts";
import { HERE, until } from "./test-computer.ts";
import { testCrypto } from "./test-crypto.ts";
import {
  LIMIT,
  NAME,
  ROW,
  needs,
  phoneWith,
  here,
  state,
  connection,
  failure,
  nextCall,
  allow,
  paired,
} from "./phone-here.ts";

void test("a phone that knows no computer says so", LIMIT, () =>
  here(async ({ link }) => {
    assert.deepEqual(link.view(), { state: "alone", removed: false });
  }),
);

void test(
  "a phone shows the computer's digits, waits for Allow and then what needs the person",
  LIMIT,
  () =>
    here(async (at) => {
      const { link, computer, box } = at;
      const invite = computer.invite();
      link.pair(invite, NAME);
      assert.deepEqual(link.view(), { state: "pairing", digits: undefined });
      const guest = await computer.guest();
      await until(() => guest.heard.length > 0);
      const [asked] = guest.heard;
      assert(asked?.type === "pair" && asked.name === NAME);
      assert.equal(Redacted.value(asked.code), Redacted.value(invite.code));
      await guest.end.answerPairing({ type: "pair", state: "waiting", digits: "042917" });
      await until(() => {
        const view = link.view();
        return view.state === "pairing" && view.digits === "042917";
      });
      assert.equal(box.text, null);

      await guest.end.allow(computer.place);
      await connection(link, "open");
      assert.deepEqual(link.view(), {
        state: "paired",
        connection: "open",
        host: HERE,
        waiting: undefined,
        old: false,
      });
      await guest.end.send(needs(ROW));
      await until(() => {
        const view = link.view();
        return view.state === "paired" && view.waiting?.length === 1;
      });
      assert.notEqual(box.text, null);
    }),
);

void test("the phone has the line and what is at work, as the computer said them last", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const { company, role } = ROW;
    const line = {
      running: { application: "7", company, role },
      entries: [{ application: "8", company: null, role: null, why: "turn", room: true }],
    } as const;
    const atWork = [{ application: "7", company, role, working: true }] as const;
    await guest.end.send({ ...needs(), line, atWork });
    const heard = () => {
      const view = at.link.view();
      return view.state === "paired" ? view : undefined;
    };
    await until(() => heard()?.waiting?.length === 0);
    assert.deepEqual([heard()?.line, heard()?.atWork], [line, atWork]);
    // It stays before the person, as from before, while the phone is away.
    at.link.back();
    assert.deepEqual([heard()?.line, heard()?.old], [line, true]);
    at.link.front();
    const again = await at.computer.guest(2);
    await again.end.allow(at.computer.place);
    await again.end.send(needs(ROW));
    await until(() => heard()?.waiting?.length === 1);
    assert.deepEqual([heard()?.line, heard()?.atWork], [undefined, undefined]);
  }),
);

void test("each way pairing can fail is told apart", LIMIT, () =>
  here(async ({ link, computer }) => {
    link.pair(computer.invite(), NAME);
    const first = await computer.guest(1);
    await until(() => first.heard.length > 0);
    await first.end.answerPairing({ type: "pair", state: "refused" });
    first.end.end();
    assert.equal(await failure(link), "codeRefused");

    link.pair(computer.invite(), NAME);
    const second = await computer.guest(2);
    await until(() => second.heard.length > 0);
    await second.end.answerPairing({ type: "pair", state: "waiting", digits: "042917" });
    await second.end.answerPairing({ type: "pair", state: "refused" });
    second.end.end();
    assert.equal(await failure(link), "refused");
    assert.notDeepEqual(second.key, first.key);

    link.pair(computer.invite(), NAME);
    const third = await computer.guest(3);
    await until(() => third.heard.length > 0);
    third.end.end();
    assert.equal(await failure(link), "lost");

    link.pair({ ...computer.invite(), key: testCrypto.newKeyPair().publicKey }, NAME);
    assert.equal(await failure(link), "wrongComputer");

    computer.close();
    link.pair(computer.invite(), NAME);
    assert.equal(await failure(link), "unreachable");
  }),
);

void test(
  "a phone that found no computer asks again with the same code when it comes back",
  LIMIT,
  () =>
    here(async (at) => {
      const { link, computer } = at;
      computer.close();
      link.pair(computer.invite(), NAME);
      assert.equal(await failure(link), "unreachable");
      await computer.open();
      // The person answered the phone's question about the local network.
      link.front();
      await allow(at, await computer.guest());
      await connection(link, "open");
    }),
);

void test("a phone allowed in the background connects once it is in front", LIMIT, () =>
  here(async (at) => {
    const { link, computer } = at;
    link.pair(computer.invite(), NAME);
    const guest = await computer.guest();
    link.back();
    await allow(at, guest);
    await until(() => guest.gone);
    await connection(link, "calling");
    assert.deepEqual(at.clock.waiting, []);
    link.front();
    await (await computer.guest(2)).end.allow(computer.place);
    await connection(link, "open");
  }),
);

void test("a phone started in the background calls nobody until it is in front", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    at.link.back();
    await until(() => guest.gone);
    const again = phoneWith(at.box, at.clock);
    again.back();
    await again.start();
    await connection(again, "calling");
    assert.deepEqual(at.clock.waiting, []);
    again.front();
    await at.computer.guest(2);
    again.back();
  }),
);

void test("the person can stop pairing, and the computer sees the phone leave", LIMIT, () =>
  here(async ({ link, computer }) => {
    link.pair(computer.invite(), NAME);
    const guest = await computer.guest();
    link.stopPairing();
    assert.deepEqual(link.view(), { state: "alone", removed: false });
    await until(() => guest.gone);
  }),
);

void test("a lost connection comes back by itself, and the list stays until then", LIMIT, () =>
  here(async (at) => {
    const { link, computer, clock } = at;
    const guest = await paired(at);
    await guest.end.send(needs(ROW));
    await until(() => {
      const view = link.view();
      return view.state === "paired" && view.waiting !== undefined;
    });
    computer.close();
    await connection(link, "calling");
    await nextCall(clock);
    await connection(link, "away");
    await computer.open();
    await nextCall(clock);
    const back = await computer.guest(2);
    const view = link.view();
    assert(view.state === "paired" && view.waiting?.length === 1);
    await back.end.allow(computer.place);
    await connection(link, "open");
  }),
);

void test("a phone learns the computer's new addresses over the open connection", LIMIT, () =>
  here(async (at) => {
    const { link, computer, box, clock } = at;
    const guest = await paired(at);
    // The person turned Tailscale on at the computer, which says where it is once more.
    const before = box.text;
    const hosts = ["100.64.0.9", ...computer.place.hosts, "fd7a:115c:a1e0::9"];
    await guest.end.allow({ ...computer.place, hosts });
    await until(() => box.text !== before);
    assert.deepEqual((await new KeptComputer(box).read())?.hosts, hosts);
    await connection(link, "open");
    // The next call goes first to where the computer answered last.
    computer.close();
    await computer.open();
    await nextCall(clock);
    await (await computer.guest(2)).end.allow(computer.place);
    await connection(link, "open");
  }),
);

void test(
  "a phone keeps the Tailscale addresses while Tailscale is off at the computer",
  LIMIT,
  () =>
    here(async (at) => {
      const { link, computer, box, clock } = at;
      const guest = await paired(at);
      const learns = async (hosts: readonly string[], keeps = hosts) => {
        const before = box.text;
        await guest.end.allow({ ...computer.place, hosts });
        await until(() => box.text !== before);
        assert.deepEqual((await new KeptComputer(box).read())?.hosts, keeps);
      };
      const away = ["100.64.0.9", "fd7a:115c:a1e0::9"];
      await learns([HERE, "192.168.1.20", ...away]);
      // Tailscale stops there, as when it updates itself, and the home address changed too.
      await learns([HERE, "192.168.1.21"], [HERE, "192.168.1.21", ...away]);
      // A list that names Tailscale's addresses again takes the place of all of them.
      await learns([HERE, "100.64.0.10"]);
      // A phone keeps no more addresses than the computer may send it.
      const home = Array.from({ length: 14 }, (_, place) => `10.0.0.${place + 1}`);
      await learns([HERE, ...home], [HERE, ...home, "100.64.0.10"]);
      await learns([HERE, ...home, "10.0.0.15"]);
      // At home the call still goes first to where the computer answered last.
      const { calls } = computer;
      computer.close();
      await computer.open();
      await nextCall(clock);
      await (await computer.guest(2)).end.allow(computer.place);
      await connection(link, "open");
      assert.equal(computer.calls, calls + 1);
    }),
);

void test("a person who asks again during a call sees that the phone is calling", LIMIT, () =>
  here(async (at) => {
    const { link, clock } = at;
    await paired(at);
    at.computer.close();
    await nextCall(clock);
    await connection(link, "away");
    await nextCall(clock);
    const { asked } = clock;
    await connection(link, "away");
    link.front();
    await connection(link, "calling");
    assert.equal(clock.asked, asked);
    await connection(link, "away");
    assert.equal(await nextCall(clock), 1000);
  }),
);

void test(
  "a phone too old for what the computer says asks for an update, and calls no more",
  LIMIT,
  () =>
    here(async (at) => {
      const { link, computer, clock } = at;
      const guest = await paired(at);
      await guest.end.say({ ...needs(), waiting: [{ ...ROW, kind: "of a later version" }] });
      await connection(link, "updatePhone");
      assert.deepEqual(clock.waiting, []);
      assert.equal(computer.calls, 1);
    }),
);

void test("the wait between two calls grows and stays under a quarter of a minute", LIMIT, () =>
  here(async (at) => {
    await paired(at);
    at.computer.close();
    const waits: number[] = [];
    for (let calls = 0; calls < 7; calls += 1) waits.push(await nextCall(at.clock));
    assert.deepEqual(waits, [1000, 2000, 4000, 8000, 15_000, 15_000, 15_000]);
  }),
);

void test(
  "a phone in the background holds no connection, and connects at once in front",
  LIMIT,
  () =>
    here(async (at) => {
      const { link, computer, clock } = at;
      const guest = await paired(at);
      link.back();
      await until(() => guest.gone);
      assert.deepEqual(clock.waiting, []);
      link.front();
      link.front();
      await (await computer.guest(2)).end.allow(computer.place);
      await connection(link, "open");
      assert.equal(computer.calls, 2);
    }),
);

void test("a phone the computer removed forgets it and says so", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    at.link.back();
    await until(() => guest.gone);
    at.link.front();
    const back = await at.computer.guest(2);
    await back.end.answerPairing({ type: "pair", state: "refused" });
    back.end.end();
    await state(at.link, "alone");
    assert.deepEqual(at.link.view(), { state: "alone", removed: true });
    await until(() => at.box.text === null);
    assert.deepEqual(at.clock.waiting, []);
  }),
);

void test("every change is told to who listens, until they leave", LIMIT, () =>
  here(async ({ link, computer }) => {
    let told = 0;
    const leave = link.listen(() => {
      told += 1;
    });
    link.pair(computer.invite(), NAME);
    assert.equal(told, 1);
    leave();
    link.stopPairing();
    assert.equal(told, 1);
  }),
);
