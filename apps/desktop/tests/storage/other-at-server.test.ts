// A second computer on another network that opens the applications of the first one through a
// stand-in of ApplyCalm's own server, over real sockets. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import { MEET_CLOSED } from "@applycalm/server-contract/meeting";
import { LOOK_MS } from "../../src/main/phone-access.ts";
import { BEAT_MS, FRESH_MS } from "../../src/main/phone-beat.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import type { OtherComputer } from "../../src/shared/other-computer.ts";
import { inTime } from "../scripted-phone.ts";
import { longMessage } from "./long-message.ts";
import { type At, atServer, holdClock, later, VERSION } from "./phone-away.ts";
import { type Desk, HERE } from "./phone-desk.ts";
import { open, pairs, type Second, second } from "./second-computer.ts";

// On code that keeps no key these tests wait for one without an end.
const LIMIT = { timeout: 20_000 };

const keyIn = ({ file }: Second): unknown => JSON.parse(readFileSync(file, "utf8")).meet;
const canMeet = (view: OtherComputer) =>
  view.state === "paired" && view.server === "ready" ? view : undefined;
const away = (view: OtherComputer) =>
  view.state === "paired" && view.connection === "away" ? view : undefined;
/** The first computer waits at the server with the key that the second one keeps. */
const knows = ({ until }: Desk) =>
  until(({ phones }) => (phones[0]?.away === true ? true : undefined));

/** The second computer, paired on one network with the first one. */
async function home({ desk, place }: At): Promise<Second> {
  const here = second(undefined, { address: place.address, version: VERSION });
  await pairs(desk, here);
  await here.until(canMeet);
  await knows(desk);
  await place.computer();
  return here;
}

/** The first computer starts again on no network that the second one could reach it on. */
async function leaves({ desk, place }: At): Promise<void> {
  desk.addresses = [];
  await desk.access.turn(false);
  await desk.access.turn(true);
  await place.computer();
}

void test(
  "It gets its key at home, and opens the other computer through the server after that",
  LIMIT,
  () =>
    atServer(async (at) => {
      const { desk, place } = at;
      desk.calls.serve(CHANNELS.listApplications, async () => []);
      const here = await home(at);
      assert.equal(open(here.link.view())?.throughServer, undefined);
      const kept = keyIn(here);
      assert.ok(Array.isArray(kept) && typeof kept[0] === "string", "The disk holds it");
      await leaves(at);
      const view = await here.until((now) => (open(now)?.throughServer ? open(now) : undefined));
      assert.deepEqual([view.server, view.host], ["ready", HERE]);
      const answer = await here.link.ask("listApplications", { after: null });
      assert.deepEqual(answer, {
        state: "done",
        value: { applications: [], total: 0, more: false },
      });

      // The server hears which version calls, and nothing else of this computer.
      const came = await place.phone();
      assert.equal(came["applycalm-version"], VERSION);
      assert.equal(came.authorization, `Bearer ${kept[0]}`);
      assert.equal(JSON.stringify(here.link.view()).includes(kept[0]), false, "No page sees it");
      assert.deepEqual([came["user-agent"], came["accept-language"]], [undefined, undefined]);
      assert.equal(came["sec-websocket-extensions"], undefined, "Nothing is compressed");
    }),
);

void test(
  "It calls through the server as the app starts again, and not once the person said Off",
  LIMIT,
  () =>
    atServer(async (at) => {
      const before = await home(at);
      await before.link.quit();
      await leaves(at);
      const server = { address: at.place.address, version: VERSION };
      const here = second(before.data, server);
      await here.link.start();
      await here.until(open);
      await at.desk.access.throughServer(false);
      // It heard that before the connection ended, and leaves the server alone from now on.
      await here.until((view) => (away(view)?.server === "notYet" ? true : undefined));
      const came = at.place.came();
      await here.link.callAgain();
      await here.until(away);
      assert.deepEqual([at.place.waiting(), at.place.came()], [0, came]);
      await here.link.quit();
      assert.equal(keyIn(here), undefined);
    }),
);

/** The first computer is back on the network of both, and hung up for nobody. */
async function returns({ desk }: At): Promise<void> {
  desk.addresses = [HERE];
  later(LOOK_MS);
  await desk.until(({ access }) => (access.state === "on" ? true : undefined));
}

const through = (view: OtherComputer) => (open(view)?.throughServer ? open(view) : undefined);
const near = (view: OtherComputer) =>
  open(view)?.throughServer === undefined ? open(view) : undefined;

/** As `atServer`, with the clock of the first computer held. */
async function withClock(body: (at: At) => Promise<void>): Promise<void> {
  holdClock();
  try {
    await atServer(body);
  } finally {
    mock.timers.reset();
  }
}

void test(
  "It goes back to the other computer's own address once that one answers again",
  LIMIT,
  () =>
    withClock(async (at) => {
      const { desk, place } = at;
      const here = await home(at);
      await leaves(at);
      await here.until(through);
      const opened = here.link.opened();
      await returns(at);
      here.link.atWindow();
      await here.until(near);
      assert.equal(here.link.opened(), opened + 1);
      assert.equal((await desk.access.view()).phones[0]?.here, true);
      assert.equal(place.waiting(), 1, "It can still come from elsewhere");
    }),
);

for (const first of ["look", "word"] as const)
  void test(
    `Coming back to the window finds the address where the ${first} is first of the two things it does`,
    LIMIT,
    () =>
      withClock(async (at) => {
        const here = await home(at);
        await leaves(at);
        await here.until(through);
        here.link.looks(false);
        await here.link.ask("getJob", "1");
        assert.equal(at.desk.access.anyHere, false);
        await returns(at);
        // The word that the person looks has no answer while the look goes on.
        const letGo = at.place.holdBack();
        if (first === "look") here.link.atWindow();
        here.link.looks(true);
        if (first === "word") here.link.atWindow();
        await here.until(near);
        letGo();
        await here.link.ask("getJob", "1");
        assert.equal(at.desk.access.anyHere, true);
      }),
  );

void test("It says again that nobody looks where that came too late to count", LIMIT, () =>
  withClock(async (at) => {
    const { desk } = at;
    const here = await home(at);
    await leaves(at);
    await here.until(through);
    // Each answer comes after all that the first computer said before it.
    const answered = () => here.link.ask("getJob", "1");
    later(BEAT_MS);
    later(FRESH_MS);
    here.link.looks(false);
    await answered();
    assert.equal(desk.access.anyHere, true, "The first computer refused it");
    await answered();
    // The app asks every ten seconds whether the person looks (other-computer-ipc.ts).
    here.link.looks(false);
    await answered();
    assert.equal(desk.access.anyHere, false);
  }),
);

void test("In a build that knows no server it keeps no key and says nothing of one", LIMIT, () =>
  atServer(async ({ desk, place }) => {
    const here = second();
    const view = await pairs(desk, here);
    const other = second(undefined, { address: place.address, version: VERSION });
    await other.link.start();
    assert.deepEqual(other.link.view(), { state: "alone", removed: false, knowsServer: true });
    assert.equal("server" in view, false);
    await here.link.quit();
    assert.equal(keyIn(here), undefined);
    const { phones } = await desk.access.view();
    assert.deepEqual(
      phones.map((phone) => phone.away),
      [false],
    );
    assert.equal(place.waiting(), 0);
  }),
);

void test(
  "It says that this app is too old for the server, and still connects at home",
  LIMIT,
  () =>
    atServer(async (at) => {
      const { desk, place } = at;
      const here = await home(at);
      place.refuse(MEET_CLOSED.tooOld);
      await leaves(at);
      assert.equal((await here.until(away)).server, "tooOld");
      desk.addresses = [HERE];
      await desk.access.turn(false);
      await desk.access.turn(true);
      await here.link.callAgain();
      await here.until(open);
    }),
);

void test("It takes no longer message from the server than the connection has", LIMIT, () =>
  atServer(async (at) => {
    const before = await home(at);
    await before.link.quit();
    await leaves(at);
    const { closed, port } = await longMessage();
    const server = { address: `http://127.0.0.1:${port}`, version: VERSION };
    const here = second(before.data, server);
    await here.link.start();
    assert.equal(await inTime(closed), 1009);
  }),
);
