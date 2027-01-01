// A phone on another network than its computer, which it meets at ApplyCalm's own server. The
// computer waits there with the desktop app's own code, and the server is the desktop's stand-in.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { MEET_CLOSED, type MeetKey, phonesKey } from "@applycalm/server-contract/meeting";
import { Redacted } from "effect";
import { type MeetingPlace, meetingPlace } from "../../../../apps/desktop/tests/meeting-place.ts";
import { KeptComputer } from "../../src/phone-side/kept.ts";
import { ComputerCall } from "../../src/phone-side/call.ts";
import { type Meets, socketAt } from "../../src/phone-side/ways.ts";
import { connection, type Here, here, LIMIT, NAME, nextCall, paired } from "./phone-here.ts";
import { TestClock } from "./test-clock.ts";
import type { PhoneLink } from "../../src/phone-side/phone-link.ts";
import { type Guest, until } from "./test-computer.ts";
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest();
/** A key as the computer makes it, and what its phone gets of it. */
function newKey() {
  const computer: MeetKey = Redacted.make(randomBytes(32).toString("base64url"));
  return { computer, phone: phonesKey(computer, sha256) };
}

const meetsAt =
  (address: string): Meets =>
  (key) => {
    const { url, headers } = socketAt({ address, version: "1.2.3" }, key);
    // The types are React Native's, which takes the headers in another place than Bun and Node.
    const socket: unknown = Reflect.construct(WebSocket, [url, { headers }]);
    assert(socket instanceof WebSocket);
    return socket;
  };

const withServer = (body: (at: Here, place: MeetingPlace) => Promise<void>) => async () => {
  const place = await meetingPlace();
  try {
    await here((at) => body(at, place), meetsAt(place.address));
  } finally {
    await place.close();
  }
};

/** The keys that the phone said it keeps, in order. */
const saidKept = ({ heard }: Guest) =>
  heard.flatMap((message) => (message.type === "meetKept" ? [Redacted.value(message.key)] : []));
const saysKept = (guest: Guest, key: MeetKey) =>
  until(() => saidKept(guest).at(-1) === Redacted.value(key));
const keysIn = async ({ box }: Here) =>
  (await new KeptComputer(box).read())?.meet?.map((key) => Redacted.value(key));
/** Waits until the safe holds these keys and no other. */
async function keeps(at: Here, keys: readonly MeetKey[] | undefined): Promise<void> {
  const wanted = keys?.map((key) => Redacted.value(key));
  while (!isDeepStrictEqual(await keysIn(at), wanted)) await new Promise(setImmediate);
}
const throughServer = ({ link }: Here) => {
  const view = link.view();
  return view.state === "paired" && view.throughServer === true;
};
/** What a computer says of its place while it is on no network that a phone at home could use. */
const NOWHERE = { hosts: [], port: 0 };

void test(
  "a phone that got its key at home reaches the computer from elsewhere, and at home again",
  LIMIT,
  withServer(async (at, place) => {
    const { link, computer, clock } = at;
    const home = await paired(at);
    const key = newKey();
    computer.waitsAt(place.address, key.computer);
    await place.computer();
    await home.end.allow({ ...computer.place, meet: key.phone });
    await saysKept(home, key.phone);
    assert.deepEqual(await keysIn(at), [Redacted.value(key.phone)], "The safe has it before that");
    assert.equal(throughServer(at), false);

    computer.leaveHome();
    await nextCall(clock);
    const out = await computer.guest(2);
    await out.end.allow({ ...NOWHERE, meet: key.phone });
    await connection(link, "open");
    assert.equal(throughServer(at), true);
    await saysKept(out, key.phone);
    assert.deepEqual((await new KeptComputer(at.box).read())?.hosts, computer.place.hosts);

    await computer.open();
    link.back();
    link.front();
    await (await computer.guest(3)).end.allow(computer.place);
    await connection(link, "open");
    assert.equal(throughServer(at), false);
  }),
);

void test(
  "a phone that heard of another network finds the computer at home again without the server",
  LIMIT,
  withServer(async (at, place) => {
    const { link, computer, clock } = at;
    const home = await paired(at);
    const key = newKey();
    computer.waitsAt(place.address, key.computer);
    await place.computer();
    await home.end.allow({ ...computer.place, meet: key.phone });
    await saysKept(home, key.phone);
    computer.leaveHome();
    await nextCall(clock);
    const out = await computer.guest(2);
    // The computer moved too, to an address that the phone never reaches.
    await out.end.allow({ hosts: ["::1"], port: computer.place.port, meet: key.phone });
    await saysKept(out, key.phone);
    assert.deepEqual((await new KeptComputer(at.box).read())?.hosts, ["::1"]);

    await computer.open();
    await place.close();
    await nextCall(clock);
    await (await computer.guest(3)).end.allow({ ...computer.place, meet: null });
    await connection(link, "open");
    assert.equal(throughServer(at), false);
    await keeps(at, undefined);
  }),
);

void test(
  "a key the computer does not wait with yet locks no phone out",
  LIMIT,
  withServer(async (at, place) => {
    const { link, computer, clock } = at;
    const home = await paired(at);
    const [first, second] = [newKey(), newKey()];
    computer.waitsAt(place.address, first.computer);
    await place.computer();
    for (const { phone } of [first, second]) {
      await home.end.allow({ ...computer.place, meet: phone });
      await saysKept(home, phone);
    }
    // The phone's last word got lost, so the computer waits with the first key.
    computer.leaveHome();
    await nextCall(clock);
    const out = await computer.guest(2);
    await out.end.allow({ ...NOWHERE, meet: second.phone });
    await connection(link, "open");
    await saysKept(out, second.phone);
    computer.waitsAt(place.address, second.computer);
    await out.end.send({ type: "meetKept", key: second.phone });
    await keeps(at, [second.phone]);
  }),
);

void test(
  "a phone forgets its keys once the way is off, and is then away",
  LIMIT,
  withServer(async (at, place) => {
    const { link, computer, clock } = at;
    const home = await paired(at);
    const key = newKey();
    computer.waitsAt(place.address, key.computer);
    await place.computer();
    await home.end.allow({ ...computer.place, meet: key.phone });
    await saysKept(home, key.phone);
    await home.end.allow({ ...computer.place, meet: null });
    await keeps(at, undefined);
    computer.leaveHome();
    await nextCall(clock);
    await connection(link, "away");
    assert.equal(place.waiting(), 1, "No phone came to the server");
  }),
);

const canMeet = (link: PhoneLink) => {
  const view = link.view();
  return view.state === "paired" && view.canMeet === true;
};

void test(
  "a phone whose safe refuses the key does not say that it keeps it",
  LIMIT,
  withServer(async (at) => {
    const { computer, box } = at;
    const home = await paired(at);
    const [first, second] = [newKey(), newKey()];
    box.fault = new Error("The safe is locked.");
    await home.end.allow({ ...computer.place, meet: first.phone });
    await until(() => box.fault === undefined);
    await until(() => !canMeet(at.link));
    // The safe is slow the next time, and the computer says the same twice meanwhile.
    const slow = Promise.withResolvers<void>();
    box.slow = slow.promise;
    for (const _ of [1, 2]) await home.end.allow({ ...computer.place, meet: second.phone });
    await home.end.send({ type: "beat", number: 7 });
    await until(() => home.heard.some(({ type }) => type === "beat"));
    assert.deepEqual(saidKept(home), []);
    slow.resolve();
    await until(() => saidKept(home).length === 2);
    assert.deepEqual(new Set(saidKept(home)), new Set([Redacted.value(second.phone)]));
    assert.deepEqual(await keysIn(at), [Redacted.value(second.phone)]);
  }),
);

void test(
  "a phone put away while its safe takes the computer and its key shows it on return",
  LIMIT,
  withServer(async (at, place) => {
    const { link, computer, box } = at;
    const slow = Promise.withResolvers<void>();
    box.slow = slow.promise;
    link.pair(computer.invite(), NAME);
    const guest = await computer.guest();
    await until(() => guest.heard.length > 0);
    const key = newKey();
    computer.waitsAt(place.address, key.computer);
    await guest.end.allow({ ...computer.place, meet: key.phone });
    await guest.end.send({ type: "beat", number: 7 });
    await until(() => guest.heard.some(({ type }) => type === "beat"));
    link.back();
    slow.resolve();
    await until(() => link.view().state === "paired");
    link.front();
    const again = await computer.guest(2);
    await again.end.allow({ ...computer.place, meet: key.phone });
    await saysKept(again, key.phone);
  }),
);

void test(
  "an Off counts at once where the safe refuses to forget the key, and the next word of it is kept",
  LIMIT,
  withServer(async (at, place) => {
    const { link, computer, clock, box } = at;
    const home = await paired(at);
    const key = newKey();
    computer.waitsAt(place.address, key.computer);
    await place.computer();
    await home.end.allow({ ...computer.place, meet: key.phone });
    await saysKept(home, key.phone);
    box.fault = new Error("The safe is locked.");
    await home.end.allow({ ...computer.place, meet: null });
    await until(() => box.fault === undefined);
    computer.leaveHome();
    await nextCall(clock);
    await connection(link, "away");
    assert.equal(place.waiting(), 1, "No phone came to the server");
    await computer.open();
    link.front();
    await (await computer.guest(2)).end.allow({ ...computer.place, meet: null });
    await keeps(at, undefined);
  }),
);

void test("a build that knows no server keeps no key for it and says so of none", LIMIT, () =>
  here(async (at) => {
    const home = await paired(at);
    await home.end.allow({ ...at.computer.place, meet: newKey().phone, name: "Study" });
    await home.end.send({ type: "beat", number: 7 });
    await until(() => home.heard.some(({ type }) => type === "beat"));
    await until(() => at.link.view().state === "paired" && at.box.text?.includes("Study"));
    assert.deepEqual([saidKept(home), await keysIn(at)], [[], undefined]);
  }),
);

void test(
  "an app too old for the server says so, goes on without it and finds the computer at home",
  LIMIT,
  withServer(async (at, place) => {
    const { link, computer, clock } = at;
    const home = await paired(at);
    const key = newKey();
    await home.end.allow({ ...computer.place, meet: key.phone });
    await saysKept(home, key.phone);
    const tooOld = () => {
      const view = link.view();
      return view.state === "paired" && view.tooOldForServer === true;
    };
    place.refuse(MEET_CLOSED.tooOld);
    computer.leaveHome();
    await nextCall(clock);
    await connection(link, "away");
    assert.equal(tooOld(), true);
    await computer.open();
    await nextCall(clock);
    await (await computer.guest(2)).end.allow({ ...computer.place, meet: key.phone });
    await connection(link, "open");
  }),
);

/** How a call from elsewhere ends when the server closes it with `code`. */
async function closedWith(code: number): Promise<readonly string[]> {
  const place = await meetingPlace();
  place.refuse(code);
  const { promise, resolve } = Promise.withResolvers<string>();
  const said: string[] = [];
  const [own, { publicKey }] = [nodeCrypto.newKeyPair(), nodeCrypto.newKeyPair()];
  const call = new ComputerCall(
    { crypto: nodeCrypto, clock: new TestClock(), meets: meetsAt(place.address) },
    { own, computer: { ...NOWHERE, key: publicKey, meet: [newKey().phone] } },
    {
      opened: () => undefined,
      heard: () => undefined,
      tooOldForServer: () => said.push("too old"),
      over: resolve,
    },
  );
  call.start();
  said.push(await promise);
  await place.close();
  return said;
}

void test("what the server says as it closes is told apart", LIMIT, async () => {
  assert.deepEqual(await closedWith(MEET_CLOSED.tooOld), ["too old", "unreachable"]);
  assert.deepEqual(await closedWith(MEET_CLOSED.nobody), ["unreachable"]);
});
