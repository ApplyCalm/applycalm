// A phone away from home that reaches this computer through ApplyCalm's own server, with the clock
// held (phone-away.ts). phone-meeting-keys.test.ts has what becomes of its keys.
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { mock, test } from "node:test";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { MEET_CLOSED } from "@applycalm/server-contract/meeting";
import { Redacted } from "effect";
import { SILENT_MS } from "../../src/main/meeting-line.ts";
import { LOOK_MS } from "../../src/main/phone-access.ts";
import { BEAT_MS, FRESH_MS, GONE_MS } from "../../src/main/phone-beat.ts";
import { PHONE_MEETING_FILE } from "../../src/main/phone-meeting-file.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { meetingPlace } from "../meeting-place.ts";
import { callsFrom, endsFor, keeps, welcomed } from "../phone-at-server.ts";
import { hearsPast, type KnownPhone, scriptedPhone } from "../scripted-phone.ts";
import { atServer, away, holdClock, isHere, later, near, VERSION } from "./phone-away.ts";
import { type Desk, deskOn, HERE, paired, withPhones } from "./phone-desk.ts";

const beat = async (phone: KnownPhone, number: number) => {
  assert.deepEqual(await hearsPast("list", phone), { type: "beat", number });
};

/** What the phone is told once the computer's port is another one than `before`. */
async function heardPort(phone: KnownPhone, before: number) {
  for (;;) {
    const said = await welcomed(phone);
    if (said.port !== before) return said;
  }
}

void test("a phone away from home is let in through the server, and the next call finds one too", () =>
  atServer(async (at) => {
    const { desk, place } = at;
    const { phone, invite, own, key, allowed } = await away(at);
    assert.deepEqual([allowed.hosts, allowed.port], [invite.hosts, invite.port]);
    assert.equal(await isHere(desk), true);
    const next = await place.computer();
    assert.deepEqual([next.version, next.forPhone], [VERSION, key]);
    // It lost its network, and calls again before this computer knows.
    const again = callsFrom(place, { key, own, invite });
    assert.deepEqual(await again.next(), { type: "opened" });
    await welcomed(again);
    await endsFor(phone);
    assert.equal(await isHere(desk), true);
  }));

/** Another program holds `port` on one network, and the person takes another one. */
async function takesOther(desk: Desk, port: number): Promise<void> {
  const other = createServer().unref();
  other.listen(port, "::1");
  await once(other, "listening");
  desk.addresses = [HERE, "::1"];
  // Settings looks at the addresses, and the page reads again once that is done.
  await desk.until(({ access }) => ("taken" in access ? true : undefined));
  await desk.access.otherPort();
  other.close();
}

const firstPhone = async ({ access }: Desk) => (await access.view()).phones[0];

void test("a phone that is here through the server needs no new code after another connection", () =>
  atServer(async (at) => {
    const { desk } = at;
    const { phone, invite } = await away(at);
    await takesOther(desk, invite.port);
    const { port } = await heardPort(phone, invite.port);
    assert.notEqual(port, invite.port);
    const known = await firstPhone(desk);
    assert.deepEqual([known?.here, known?.tailscale], [true, "notYet"]);
    await desk.access.throughServer(false);
    // It heard the port and never said that it keeps it, which its safe can refuse.
    assert.equal((await firstPhone(desk))?.tailscale, "addAgain");
  }));

void test("a phone that can come back through the server needs none either, until that way is off", () =>
  atServer(async (at) => {
    const { desk } = at;
    const { phone, invite } = await away(at);
    phone.leave();
    await desk.until(({ phones }) => (phones[0]?.here === false ? true : undefined));
    await takesOther(desk, invite.port);
    assert.equal((await firstPhone(desk))?.tailscale, "notYet");
    await desk.access.throughServer(false);
    assert.equal((await firstPhone(desk))?.tailscale, "addAgain");
  }));

/** What is known of each phone's way over Tailscale, by its name. */
const overTailscale = async ({ access }: Desk) =>
  new Map((await access.view()).phones.map(({ name, tailscale }) => [name, tailscale]));

void test("a phone that the server knows needs none while Phone access is off, also after a restart", () =>
  atServer(async (at) => {
    const { desk, place } = at;
    const { phone, invite } = await away(at);
    await paired(desk, "Omar’s phone");
    phone.leave();
    await takesOther(desk, invite.port);
    // The other phone never said that it keeps a key for the server.
    const wanted = new Map([
      ["Rana’s phone", "notYet"],
      ["Omar’s phone", "addAgain"],
    ]);
    assert.deepEqual(await overTailscale(desk), wanted);
    await desk.access.turn(false);
    assert.deepEqual(await overTailscale(desk), wanted);
    const next = await deskOn(desk.data, { address: place.address, version: VERSION });
    await next.access.start();
    assert.deepEqual(await overTailscale(next), wanted);
    await next.access.throughServer(false);
    assert.equal((await overTailscale(next)).get("Rana’s phone"), "addAgain");
    assert.deepEqual(next.faults, []);
  }));

void test("a phone hears that it is to keep no key while the way through the server is off", async () => {
  const place = await meetingPlace();
  const server = { address: place.address, version: VERSION };
  try {
    await withPhones(async (desk) => {
      const { phone, invite } = await paired(desk, "Rana’s phone");
      const again = scriptedPhone(invite, phone.own);
      assert.deepEqual(await again.next(), { type: "opened" });
      assert.equal((await welcomed(again)).meet, null);
      await endsFor(phone);
      await desk.access.throughServer(true);
      assert.ok(Redacted.isRedacted((await welcomed(again)).meet), "It is offered one");
      // This phone says nothing of the key, as an app from before the server.
      await desk.access.throughServer(false);
      assert.equal((await welcomed(again)).meet, null);
      assert.equal(place.waiting(), 0);
    }, server);
  } finally {
    await place.close();
  }
});

void test("turned off, the server is left at once and the keys are gone, and a phone at home stays", () =>
  atServer(async (at) => {
    const { desk, place } = at;
    const { phone, invite, own, key } = await away(at);
    const file = join(desk.data, PHONE_MEETING_FILE);
    assert.ok(existsSync(file));
    await place.computer();
    await desk.access.throughServer(false);
    assert.equal((await welcomed(phone)).meet, null, "It hears that its key is worth nothing");
    await endsFor(phone);
    assert.equal(existsSync(file), false);
    const home = scriptedPhone(invite, own);
    assert.deepEqual(await home.next(), { type: "opened" });
    assert.equal((await welcomed(home)).meet, null);
    assert.deepEqual(await callsFrom(place, { key, own, invite }).next(), { type: "closed" });
    await desk.access.throughServer(true);
    // The phone at home hears of a new key, and the one from before opens nothing.
    assert.notEqual(await keeps(home, (await welcomed(home)).meet), key);
    await place.computer();
    assert.deepEqual(await callsFrom(place, { key, own, invite }).next(), { type: "closed" });
  }));

void test("turned off, a phone that answers nothing is cut off too, and what it said last does nothing", () =>
  atServer(async (at) => {
    const { desk, place } = at;
    const done: unknown[] = [];
    desk.calls.serve(CHANNELS.skipJob, async (input) => void done.push(input));
    const { phone } = await away(at);
    await place.computer();
    const letGo = place.holdBack();
    await phone.send({ type: "call", id: 1, name: "skipJob", input: "late" });
    // Neither the phone nor the server hears this computer hang up.
    for (const line of place.lines()) line.pause();
    await desk.access.throughServer(false);
    // Its socket is still open then, and would hold the notifications of the person's phone.
    assert.deepEqual([await isHere(desk), desk.access.anyHere], [false, false]);
    letGo();
    assert.deepEqual([done, place.waiting()], [[], 0]);
  }));

void test("whoever holds the key of a phone for the server is not let in without the phone's own", () =>
  atServer(async ({ desk, place }) => {
    const { phone, invite, key } = await near(desk);
    await place.computer();
    const stranger = callsFrom(place, { key, invite, own: nodeCrypto.newKeyPair() });
    assert.deepEqual(await stranger.next(), { type: "opened" });
    assert.deepEqual(await stranger.next(), { type: "closed" });
    // Another phone the person allows is not let in with this one's key either.
    const other = await paired(desk, "Omar’s phone");
    await place.computer();
    const swapped = callsFrom(place, { key, invite, own: other.phone.own });
    assert.deepEqual(await swapped.next(), { type: "opened" });
    assert.deepEqual(await swapped.next(), { type: "closed" });
    // The phone at home noticed nothing of it.
    await phone.send({ type: "call", id: 1, name: "getJob", input: "42" });
    assert.deepEqual(await hearsPast("list", phone), { type: "answer", id: 1, done: false });
  }));

void test("no code is taken through the server", () =>
  atServer(async (at) => {
    const { desk, place } = at;
    const { phone, invite } = await away(at);
    await place.computer();
    await desk.access.showCode();
    await phone.send({ type: "pair", code: invite.code, name: "Rana’s phone" });
    await endsFor(phone);
    assert.equal((await desk.access.view()).pairing?.state, "code");
  }));

void test("a press that the server held back does nothing, and one after it does", async () => {
  holdClock();
  try {
    await atServer(async (at) => {
      const done: unknown[] = [];
      at.desk.calls.serve(CHANNELS.skipJob, async (input) => void done.push(input));
      const { phone } = await away(at);
      later(BEAT_MS);
      await beat(phone, 1);
      const letGo = at.place.holdBack();
      await phone.send({ type: "beat", number: 1 });
      await phone.send({ type: "tap", id: 1, tab: 3, picture: 1, x: 5, y: 5 });
      await phone.send({ type: "call", id: 2, name: "skipJob", input: "late" });
      later(FRESH_MS);
      letGo();
      const answers = [await hearsPast("list", phone), await hearsPast("list", phone)];
      // The next number leaves as soon as the late answer to the first one is here.
      assert.deepEqual(answers, [
        { type: "beat", number: 2 },
        { type: "input", id: 1, became: "notReady" },
      ]);
      assert.deepEqual(await hearsPast("list", phone), { type: "answer", id: 2, done: false });
      await phone.send({ type: "beat", number: 2 });
      await phone.send({ type: "call", id: 4, name: "skipJob", input: "in time" });
      assert.deepEqual(await hearsPast("list", phone), { type: "answer", id: 4, done: true });
      assert.deepEqual(done, ["in time"]);
      // No tab is open here, so a press that is taken hears that.
      await phone.send({ type: "tap", id: 3, tab: 3, picture: 1, x: 5, y: 5 });
      assert.deepEqual(await hearsPast("list", phone), {
        type: "input",
        id: 3,
        became: "otherTab",
      });
    });
  } finally {
    mock.timers.reset();
  }
});

void test("a phone that says nothing back is gone, so it holds no tab and gets notifications", async () => {
  holdClock();
  try {
    await atServer(async (at) => {
      const { phone } = await away(at);
      later(BEAT_MS);
      await beat(phone, 1);
      later(GONE_MS - BEAT_MS);
      await endsFor(phone);
      await at.desk.until(({ phones }) => (phones[0]?.here === false ? true : undefined));
    });
  } finally {
    mock.timers.reset();
  }
});

void test("a call through the server counts as newer than a connection at home after the wait began", () =>
  atServer(async ({ desk, place }) => {
    const { phone, invite, own, key } = await near(desk);
    await place.computer();
    // It connects again at home while the socket at the server waits already.
    const home = scriptedPhone(invite, own);
    assert.deepEqual(await home.next(), { type: "opened" });
    await welcomed(home);
    await endsFor(phone);
    const out = callsFrom(place, { key, own, invite });
    assert.deepEqual(await out.next(), { type: "opened" });
    await welcomed(out);
    await endsFor(home);
  }));

void test("a phone the person removes is told so and has no way in any more", () =>
  atServer(async (at) => {
    const { desk, place } = at;
    const { phone, invite, own, key } = await away(at);
    const { socket } = await place.computer();
    const closed = new Promise((resolve) => socket.on("close", resolve));
    const [row] = (await desk.access.view()).phones;
    await desk.access.remove(Number(row?.id));
    assert.deepEqual(await hearsPast("list", phone), { type: "pair", state: "refused" });
    await endsFor(phone);
    await closed;
    // This waits for the keys, which are taken out while Remove is already answered.
    await desk.access.throughServer(true);
    assert.equal(existsSync(join(desk.data, PHONE_MEETING_FILE)), false);
    assert.deepEqual(await callsFrom(place, { key, own, invite }).next(), { type: "closed" });
  }));

void test("a computer with no network of its own is still reached, and says that it is nowhere", () =>
  atServer(async ({ desk, place }) => {
    const { phone, invite, own, key } = await near(desk);
    await place.computer();
    desk.addresses = [];
    await desk.access.turn(false);
    assert.deepEqual(await hearsPast("list", phone), { type: "closed" });
    await desk.access.turn(true);
    assert.deepEqual((await desk.access.view()).access, { state: "noAddress" });
    await place.computer();
    const out = callsFrom(place, { key, own, invite });
    assert.deepEqual(await out.next(), { type: "opened" });
    assert.deepEqual((await welcomed(out)).hosts, []);
    assert.equal(await isHere(desk), true);
  }));

void test("as its network goes, the computer cuts off the phone at home and calls the server at once", async () => {
  holdClock();
  try {
    await atServer(async ({ desk, place }) => {
      const home = await near(desk);
      const { socket } = await place.computer();
      // Without another network it would come again after ten minutes.
      socket.close(MEET_CLOSED.replaced);
      await once(socket, "close");
      // The end of another call says that this one is over at both ends.
      await endsFor(callsFrom(place, { ...home, key: "nobody" }));
      desk.addresses = [];
      later(LOOK_MS);
      await endsFor(home.phone);
      await place.computer();
    });
  } finally {
    mock.timers.reset();
  }
});

void test("a server that forgot this computer is called again", async () => {
  holdClock();
  try {
    await atServer(async ({ desk, place }) => {
      await near(desk);
      await place.computer();
      later(SILENT_MS + LOOK_MS);
      await place.computer();
    });
  } finally {
    mock.timers.reset();
  }
});

void test("Settings sees the choice and which phones can come from elsewhere", () =>
  atServer(async ({ desk }) => {
    const { access } = desk;
    const seen = async () => {
      const view = await access.view();
      return [view.away, view.phones.map((one) => one.away)];
    };
    const { phone } = await paired(desk, "Rana’s phone");
    assert.deepEqual(await seen(), [{ choice: "on" }, [false]]);
    await access.throughServer(true);
    const told = desk.told();
    await keeps(phone, (await welcomed(phone)).meet);
    assert.deepEqual(await seen(), [{ choice: "on" }, [true]]);
    assert.ok(desk.told() > told, "The page reads it again");
    await access.throughServer(false);
    assert.deepEqual(await seen(), [{ choice: "off" }, [null]]);
  }));

void test("Settings sees what keeps phones from coming from elsewhere", () =>
  atServer(async ({ desk, place }) => {
    await near(desk);
    const trouble = (wanted: string | undefined) =>
      desk.until((view) =>
        view.away?.choice === "on" && view.away.trouble === wanted ? true : undefined,
      );
    (await place.computer()).socket.close(MEET_CLOSED.replaced);
    await trouble("replaced");
    await desk.access.turn(false);
    await trouble(undefined);
    await place.close();
    await desk.access.turn(true);
    await trouble("noServer");
  }));

void test("a build that knows no server shows no way through one", () =>
  withPhones(async (desk) => {
    await paired(desk, "Rana’s phone");
    const view = await desk.access.view();
    assert.deepEqual([view.away, view.phones.map((phone) => phone.away)], [null, [null]]);
  }));
