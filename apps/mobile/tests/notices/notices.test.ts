// When the phone gets notifications while its app is closed, and what the server and the computer
// know for that. Made-up data only (AGENTS.md, rule 8).
import { deepEqual, equal, notEqual } from "node:assert/strict";
import { test } from "node:test";
import { NoticesWay } from "@applycalm/core/phone-link/notices";
import { askServer } from "@applycalm/server-contract/client";
import { AppTooOld } from "@applycalm/server-contract/refusals";
import { Effect, Redacted, Schema } from "effect";
import { TOKEN_MS } from "../../src/notices/notices.ts";
import { callsOf } from "../../../../packages/core/tests/phone-side/open-here.ts";
import { answers } from "../finds/look-here.ts";
import { connection, LIMIT, state } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { TestComputer, until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import {
  allowsCalls,
  connects,
  noticesHere,
  pairs,
  returns,
  takes,
  TOKEN,
  turnedOn,
} from "./notices-here.ts";

const wayIn = Schema.decodeUnknownSync(NoticesWay);

void test("nothing leaves the phone before the person turned them on", LIMIT, () =>
  noticesHere(async (now) => {
    const { notices, server, system, box } = now;
    now.wants(false);
    const guest = await returns(now);
    notices.front();
    await notices.settled();
    equal(notices.shown(), "off");
    deepEqual([server.versions.size, system.asked, box.text], [0, [], null]);
    deepEqual(callsOf(guest, "setNotices"), []);
  }),
);

void test("the computer gets a way to the phone that reaches it and no other", LIMIT, () =>
  noticesHere(async (now, guest) => {
    const { notices, server, says } = now;
    now.wants(false);
    now.wants(true);
    equal(notices.shown(), "working");
    const way = wayIn(await takes(guest));
    await says("on");
    equal(way.language, "ar");
    equal(way.phone, now.phone().id);
    const { change: _change, computers: _computers, ...told } = now.phone().state ?? {};
    deepEqual(told, { sandbox: true, notices: TOKEN, lockScreen: null, system: "ios" });
    const at = { address: "https://server.example.com", version: "1.0.0", fetch: server.fetch };
    const notice = { title: "Shop manager", body: "Harbour Lane Books", replaces: "on" };
    await Effect.runPromise(
      askServer(at, way.key, ({ sending }) =>
        sending.sendNotice({ params: { phone: way.phone }, payload: notice }),
      ),
    );
    deepEqual(server.notices, [{ ...notice, phone: way.phone }]);
    notEqual(now.phone().key, Redacted.value(way.key));
  }),
);

void test("a phone that shows none asks for its settings, and turns on after them", LIMIT, () =>
  noticesHere(async ({ notices, server, says, system, wants }, guest) => {
    system.allowed = false;
    wants(true);
    await says("refused");
    equal(server.versions.size, 0);
    system.allowed = true;
    notices.front();
    await takes(guest);
    await says("on");
    // Turned off there again, the server need not know this phone any more.
    system.allowed = false;
    notices.front();
    equal(await answers(guest, ["setNotices", 2]), null);
    await says("refused");
    equal(server.phones.size, 0);
  }),
);

void test("a server that does not answer leaves them off until the next try", LIMIT, () =>
  noticesHere(async ({ notices, server, says, wants }, guest) => {
    server.down = true;
    wants(true);
    await says("serverAway");
    server.down = false;
    notices.again();
    equal(notices.shown(), "working");
    await takes(guest);
    await says("on");
    equal(server.phones.size, 1);
  }),
);

void test("a phone without internet gets no address from its system, and says so", LIMIT, () =>
  noticesHere(async ({ at, says, system, wants }) => {
    system.token = undefined;
    wants(true);
    await until(() => at.clock.waiting.some(({ ms }) => ms === TOKEN_MS));
    at.clock.pass(TOKEN_MS);
    await says("systemAway");
  }),
);

void test("an app too old for the server asks for its update", LIMIT, () =>
  noticesHere(async ({ server, says, wants }) => {
    server.tooOld = new AppTooOld();
    wants(true);
    await says("updatePhone");
  }),
);

void test("the server hears nothing while no computer can take the way", LIMIT, () =>
  noticesHere(async (now, first) => {
    const { at, server, says } = now;
    first.end.end();
    await connection(at.link, "calling");
    now.wants(true);
    await says("computerAway");
    // This one is from before the call.
    at.link.back();
    at.link.front();
    await allowsCalls(await at.computer.guest(2), at.computer.place, ["getJob"]);
    await says("updateComputer");
    equal(server.versions.size, 0);
    await takes(await returns(now));
    await says("on");
  }),
);

void test("a computer that cannot reach the server is said to, and tries again", LIMIT, () =>
  noticesHere(async ({ notices, says, wants }, guest) => {
    wants(true);
    const way = await takes(guest, false);
    await says("unreached");
    notices.again();
    deepEqual(await takes(guest, true, 2), way);
    await says("on");
  }),
);

void test("a computer too old for the server asks for its update", LIMIT, () =>
  noticesHere(async ({ says, wants }, guest) => {
    wants(true);
    await answers(guest, ["setNotices", 1], { reached: false, outdated: true });
    await says("updateComputer");
  }),
);

void test("a phone whose computer never reached it does not say on as it starts", LIMIT, () =>
  noticesHere(async (now, guest) => {
    now.wants(true);
    await takes(guest, false);
    await now.says("unreached");
    guest.end.end();
    await now.restarts();
    await now.says("computerAway");
  }),
);

void test(
  "the app that starts again goes on with the same way, also without its computer",
  LIMIT,
  () =>
    turnedOn(async (now, guest) => {
      const before = now.phone();
      const way = callsOf(guest, "setNotices")[0]?.input;
      guest.end.end();
      const starts = now.restarts();
      equal(now.notices.shown(), "starting");
      await starts;
      await now.says("on");
      deepEqual(await takes(await connects(now, 2)), way);
      await now.notices.settled();
      equal(now.notices.shown(), "on");
      equal(now.phone().key, before.key);
      equal(now.server.phones.size, 1);
    }),
);

void test("turned off, neither the server nor the phone nor the computer knows of it", LIMIT, () =>
  turnedOn(async ({ notices, server, system, box, wants }, guest) => {
    const { cleared } = system;
    wants(false);
    equal(await answers(guest, ["setNotices", 2]), null);
    await notices.settled();
    equal(notices.shown(), "off");
    equal(server.phones.size, 0);
    equal(box.text, null);
    // A tap on one that still stood there would open nothing.
    equal(system.cleared, cleared + 1);
  }),
);

void test(
  "an app that ended while it was turned off takes the notifications away later",
  LIMIT,
  () =>
    turnedOn(async (now, guest) => {
      await now.notices.settled();
      const { calls } = now;
      const { cleared } = now.system;
      now.slow = new Promise(() => undefined);
      now.wants(false);
      await answers(guest, ["setNotices", 2]);
      await until(() => now.calls > calls);
      now.slow = Promise.resolve();
      await now.restarts();
      await now.says("off");
      equal(now.system.cleared, cleared + 1);
    }),
);

void test(
  "turned off without the server, the phone says so and deletes it there later",
  LIMIT,
  () =>
    turnedOn(async ({ notices, server, says, box, wants }, guest) => {
      server.down = true;
      wants(false);
      await answers(guest, ["setNotices", 2]);
      await says("leaving");
      equal(server.phones.size, 1);
      notices.again();
      equal(notices.shown(), "deleting");
      await says("leaving");
      server.down = false;
      notices.front();
      await says("off");
      equal(server.phones.size, 0);
      equal(box.text, null);
    }),
);

void test("turned off without the computer, that hears it on the next connection", LIMIT, () =>
  turnedOn(async (now, guest) => {
    guest.end.end();
    await connection(now.at.link, "calling");
    now.wants(false);
    await now.notices.settled();
    equal(now.notices.shown(), "off");
    await now.restarts();
    equal(await answers(await connects(now, 2), ["setNotices", 1]), null);
    await now.notices.settled();
    equal(now.box.text, null);
  }),
);

void test("a computer that may have the way hears that it is over", LIMIT, () =>
  noticesHere(async (now, guest) => {
    const { notices, server, box } = now;
    now.wants(true);
    await until(() => callsOf(guest, "setNotices").length === 1);
    // It kept the way, and its answer never came.
    guest.end.end();
    await connection(now.at.link, "calling");
    now.wants(false);
    await notices.settled();
    equal(notices.shown(), "off");
    equal(server.phones.size, 0);
    equal(await answers(await returns(now), ["setNotices", 1]), null);
    await notices.settled();
    equal(box.text, null);
  }),
);

void test("turned off while it is turned on, it ends off with nothing left", LIMIT, () =>
  noticesHere(async (now) => {
    const { notices, server, box } = now;
    const { promise, resolve } = Promise.withResolvers<void>();
    now.slow = promise;
    now.wants(true);
    await until(() => now.calls > 0);
    now.wants(false);
    resolve();
    await notices.settled();
    equal(notices.shown(), "off");
    deepEqual([server.phones.size, box.text], [0, null]);
  }),
);

void test("a yes is for one computer, and another one needs its own", LIMIT, () =>
  turnedOn(async (now, guest) => {
    const { at, server, wants } = now;
    const first = now.phone().key;
    const before = wayIn(callsOf(guest, "setNotices")[0]?.input);
    const other = new TestComputer();
    await other.open();
    try {
      const { promise, resolve } = Promise.withResolvers<void>();
      now.slow = promise;
      await at.link.forget();
      await state(at.link, "alone");
      // The next computer comes while the phone still ends the first one's.
      const next = await pairs({ ...at, computer: other });
      resolve();
      await until(() => server.phones.size === 0);
      await now.notices.settled();
      equal(now.notices.shown(), "off");
      deepEqual(callsOf(next, "setNotices"), []);
      // Nor does the yes that the settings still hold count for it as the app starts anew.
      await now.restarts();
      const again = await other.guest(2);
      await allowsCalls(again, other.place);
      await connection(now.link, "open");
      await now.notices.settled();
      equal(now.notices.shown(), "off");
      deepEqual([callsOf(again, "setNotices"), server.phones.size], [[], 0]);
      wants(true);
      const way = wayIn(await takes(again));
      await now.says("on");
      notEqual(way.phone, before.phone);
      notEqual(Redacted.value(way.key), Redacted.value(before.key));
      notEqual(now.phone().key, first);
    } finally {
      other.close();
    }
  }),
);

void test(
  "a safe that fails as the computer is forgotten is said to, until the next try",
  LIMIT,
  () =>
    turnedOn(async (now) => {
      const { at, box, notices, server, says } = now;
      box.fault = new Error("The safe is locked.");
      await at.link.forget();
      await says("failed");
      equal(server.phones.size, 1);
      notices.again();
      equal(notices.shown(), "deleting");
      await says("off");
      deepEqual([server.phones.size, box.text], [0, null]);
    }),
);

void test("an app too old to have the server delete the phone asks for its update", LIMIT, () =>
  turnedOn(async ({ notices, server, says, wants }, guest) => {
    server.tooOld = new AppTooOld();
    wants(false);
    equal(await answers(guest, ["setNotices", 2]), null);
    await says("updateToLeave");
    server.tooOld = undefined;
    notices.front();
    await says("off");
    equal(server.phones.size, 0);
  }),
);

void test("a phone the server lost while the app is open registers again", LIMIT, () =>
  turnedOn(async (now, guest) => {
    const { notices, server, says } = now;
    server.phones.clear();
    // The computer heard so with its next notification, and deleted the way.
    notices.front();
    await takes(guest, false, 2);
    await says("unreached");
    notices.again();
    const way = wayIn(await takes(guest, true, 3));
    await says("on");
    equal(way.phone, now.phone().id);
  }),
);

void test("a phone the server does not know any more registers again", LIMIT, () =>
  turnedOn(async (now) => {
    now.server.phones.clear();
    await now.restarts();
    const way = wayIn(await takes(await connects(now, 2)));
    await now.says("on");
    equal(way.phone, now.phone().id);
  }),
);

void test(
  "a new address goes to the server once, also after the phone's clock went back",
  LIMIT,
  () =>
    turnedOn(async (now, guest) => {
      const { notices, server, system } = now;
      const { state: before } = now.phone();
      notices.front();
      await takes(guest, true, 2);
      await notices.settled();
      equal(now.phone().state, before);
      const [kept] = server.phones.values();
      if (kept?.state !== undefined) kept.state = { ...kept.state, change: Date.now() * 2 };
      system.token = "cd".repeat(32);
      notices.front();
      await takes(guest, true, 3);
      await notices.settled();
      equal(now.phone().state?.notices, system.token);
      equal(notices.shown(), "on");
    }),
);

void test("the app's language goes to the computer when the person changes it", LIMIT, () =>
  turnedOn(async ({ notices }, guest) => {
    notices.speaks("en", "Applications that need you");
    equal(wayIn(await takes(guest, true, 2)).language, "en");
  }),
);

void test("what the safe lost begins anew, and a safe that fails is said to", LIMIT, () =>
  turnedOn(async (now) => {
    now.box.text = "nonsense";
    await now.restarts();
    await takes(await connects(now, 2));
    await now.says("on");
    now.box.fault = new Error("The safe is locked.");
    await now.restarts();
    await now.says("failed");
    now.notices.again();
    await takes(await connects(now, 3));
    await now.says("on");
  }),
);

void test("the notifications go once the list the app shows is new", LIMIT, () =>
  turnedOn(async (now) => {
    const { notices, system } = now;
    await notices.settled();
    const before = system.cleared;
    await takes(await returns(now));
    await notices.settled();
    equal(system.cleared, before + 1);
  }),
);
