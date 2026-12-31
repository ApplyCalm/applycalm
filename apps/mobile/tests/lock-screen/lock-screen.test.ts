// When the status on the lock screen comes, changes and goes.
import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import type { LinkView } from "../../src/link/phone-link.ts";
import { isolated } from "../../src/isolated.ts";
import type { Content } from "@applycalm/core/phone-link/lock-screen";
import { LASTS_MS, LockScreen, OLD_MS } from "../../src/lock-screen/lock-screen.ts";
import { lockScreenWords } from "../../src/lock-screen/words.ts";
import { wordsIn } from "../../src/words.ts";
import { here as withComputer, LIMIT, needs, paired as pairs, ROW } from "../link/phone-here.ts";
import { TestClock } from "../link/test-clock.ts";
import { until } from "../link/test-computer.ts";

/** The phone's own lock screen, which shows one status and says what it was told. */
class TestPhone {
  readonly told: string[] = [];
  /** What stands there, as one from before the app started does too. */
  shown: string | undefined;
  /** One the system ended itself, which can stay there for hours and takes no more words. */
  left: string | undefined;
  oldAt = 0;
  off = false;
  fails = false;

  readonly #status = {
    update: async ({ heading }: Content, old: Date) => {
      if (this.fails) throw new Error("It ended meanwhile.");
      this.told.push(`update ${heading}`);
      this.shown = heading;
      this.oldAt = old.getTime();
    },
    end: async () => {
      if (this.fails) throw new Error("The phone is busy.");
      if (this.shown === undefined && this.left === undefined) return;
      this.told.push("end");
      this.shown = undefined;
      this.left = undefined;
    },
  };

  /** The system ends one after eight hours. */
  readonly expires = () => {
    this.left = this.shown;
    this.shown = undefined;
  };

  readonly start = async ({ heading }: Content, old: Date) => {
    if (this.off) return undefined;
    this.told.push(`start ${heading}`);
    this.shown = heading;
    this.oldAt = old.getTime();
    return this.#status;
  };
  readonly running = async () => (this.shown === undefined ? [] : [this.#status]);
}

const spoken = (language: "en" | "ar") =>
  lockScreenWords(language, wordsIn(language).t, () => "says");
const ONE = `Needs you: ${isolated("Harbour Lane Books")}`;
const TWO = "2 applications need you";

const paired = (applications: readonly string[], old = false): LinkView => ({
  state: "paired",
  connection: old ? "calling" : "open",
  host: "192.168.1.20",
  waiting: applications.map((application) => ({ ...ROW, application })),
  old,
});

function here(phone = new TestPhone()) {
  const clock = new TestClock();
  let view: LinkView = { state: "starting" };
  const hears = new Set<() => void>();
  const link = {
    view: () => view,
    listen: (changed: () => void) => {
      hears.add(changed);
      return () => hears.delete(changed);
    },
  };
  const time = { now: 1000 };
  const screen = new LockScreen({ link, clock, phone, now: () => time.now });
  screen.speaks(spoken("en"));
  screen.wanted(true);
  /** The computer or the connection says `next`, and the phone had time to show it. */
  const says = async (next: LinkView) => {
    view = next;
    for (const changed of hears) changed();
    await screen.settled();
  };
  return { clock, phone, screen, says, time };
}

void test("it comes once something waits, changes with it and goes when nothing is left", async () => {
  const { phone, says } = here();
  await says(paired([]));
  await says(paired(["1"]));
  await says(paired(["1", "2"]));
  await says(paired([]));
  deepEqual(phone.told, [`start ${ONE}`, `update ${TWO}`, "end"]);
});

void test("the same status said again tells the phone nothing", async () => {
  const { phone, says } = here();
  await says(paired(["1"]));
  await says(paired(["1"]));
  deepEqual(phone.told, [`start ${ONE}`]);
});

void test("it is renewed before it counts as old, and once more as the connection ends", async () => {
  const { clock, phone, screen, says } = here();
  await says(paired(["1"]));
  equal(phone.oldAt, 1000 + OLD_MS);
  const [renews] = clock.waiting;
  equal(renews !== undefined && renews.ms < OLD_MS, true);
  // Another part of the list changed, which says nothing new of the status and puts nothing off.
  await says(paired(["1"]));
  equal(clock.waiting[0], renews);
  clock.pass();
  await screen.settled();
  await says(paired(["1"], true));
  deepEqual(phone.told, [`start ${ONE}`, `update ${ONE}`, `update ${ONE}`]);
  // Nothing is known from here on, so it grows old by itself.
  equal(clock.waiting.length, 0);
});

void test("one from before the app started goes on, and is not doubled", async () => {
  const phone = new TestPhone();
  phone.shown = ONE;
  const { says } = here(phone);
  await says(paired(["1", "2"]));
  deepEqual(phone.told, [`update ${TWO}`]);
});

void test("one the person swiped away stays away until all of it is over", async () => {
  const { phone, says } = here();
  await says(paired(["1"]));
  phone.shown = undefined;
  await says(paired(["1", "2"]));
  deepEqual(phone.told, [`start ${ONE}`]);
  await says(paired([]));
  await says(paired(["3"]));
  deepEqual(phone.told, [`start ${ONE}`, `start ${ONE}`]);
});

void test("one that was swiped away stays away for longer than one lasts", async () => {
  const { phone, says, time } = here();
  await says(paired(["1"]));
  phone.shown = undefined;
  await says(paired(["1", "2"]));
  time.now += LASTS_MS;
  await says(paired(["1"]));
  deepEqual(phone.told, [`start ${ONE}`]);
});

void test("another takes the place of one that the system ended after eight hours", async () => {
  const { phone, says, time } = here();
  await says(paired(["1"]));
  time.now += LASTS_MS;
  phone.expires();
  await says(paired(["1", "2"]));
  deepEqual(phone.told, [`start ${ONE}`, "end", `start ${TWO}`]);
  equal(phone.left, undefined);
});

void test("turned off, it goes too where the system ended it and left it there", async () => {
  const { phone, screen, says } = here();
  await says(paired(["1"]));
  phone.expires();
  screen.wanted(false);
  await screen.settled();
  deepEqual([phone.told, phone.left], [[`start ${ONE}`, "end"], undefined]);
});

void test("one from before the app started that is gone brings another", async () => {
  const phone = new TestPhone();
  phone.shown = ONE;
  const { says } = here(phone);
  await says(paired(["1", "2"]));
  phone.expires();
  await says(paired(["1"]));
  deepEqual(phone.told, [`update ${TWO}`, `start ${ONE}`]);
});

void test("other words for an old list do not make it look new", async () => {
  const { phone, screen, says, time } = here();
  await says(paired(["1"]));
  time.now += 60_000;
  await says(paired(["1"], true));
  const lost = 1000 + 60_000;
  equal(phone.oldAt, lost + OLD_MS);
  time.now += OLD_MS;
  screen.speaks(spoken("ar"));
  await screen.settled();
  equal(phone.told.length, 3);
  equal(phone.oldAt, lost + OLD_MS);
});

void test("an old list starts nothing", async () => {
  const { phone, says } = here();
  await says(paired(["1"], true));
  deepEqual(phone.told, []);
});

void test("it goes with the computer, also where the phone was removed there", async () => {
  const { phone, says } = here();
  await says(paired(["1"]));
  await says({ state: "alone", removed: true });
  deepEqual(phone.told, [`start ${ONE}`, "end"]);
});

void test("the person turns it off and on again", async () => {
  const { phone, screen, says } = here();
  await says(paired(["1"]));
  screen.wanted(false);
  await screen.settled();
  await says(paired(["1", "2"]));
  screen.wanted(true);
  await screen.settled();
  deepEqual(phone.told, [`start ${ONE}`, "end", `start ${TWO}`]);
});

void test("a phone that does not allow it says so, and takes it once it does", async () => {
  const { phone, screen, says } = here();
  let heard = 0;
  screen.listen(() => {
    heard += 1;
  });
  phone.off = true;
  await says(paired(["1"]));
  deepEqual([screen.refused(), heard], [true, 1]);
  phone.off = false;
  await says(paired(["1", "2"]));
  deepEqual([screen.refused(), heard], [false, 2]);
  deepEqual(phone.told, [`start ${TWO}`]);
});

void test("what the phone refused is forgotten once there is nothing to show", async () => {
  const { phone, screen, says } = here();
  phone.off = true;
  await says(paired(["1"]));
  await says(paired([]));
  equal(screen.refused(), false);
});

void test("another language rewrites it", async () => {
  const { phone, screen, says } = here();
  await says(paired(["1"]));
  screen.speaks(spoken("ar"));
  await screen.settled();
  deepEqual(phone.told, [`start ${ONE}`, `update بانتظارك: ${isolated("Harbour Lane Books")}`]);
});

void test("a status that takes no word is told again soon, also that it has to go", async () => {
  const { clock, phone, screen, says } = here();
  await says(paired(["1"]));
  phone.fails = true;
  await says(paired(["1", "2"]));
  phone.fails = false;
  clock.pass();
  await screen.settled();
  phone.fails = true;
  screen.wanted(false);
  await screen.settled();
  phone.fails = false;
  clock.pass();
  await screen.settled();
  deepEqual(phone.told, [`start ${ONE}`, `update ${TWO}`, "end"]);
  equal(clock.waiting.length, 0);
});

void test("it follows a real computer, and goes as the person forgets it", LIMIT, () =>
  withComputer(async (at) => {
    const phone = new TestPhone();
    const parts = { link: at.link, clock: new TestClock(), phone, now: () => 1000 };
    const screen = new LockScreen(parts);
    screen.speaks(spoken("en"));
    screen.wanted(true);
    const guest = await pairs(at);
    await guest.end.send(needs(ROW));
    await until(() => phone.shown !== undefined);
    at.link.back();
    await screen.settled();
    equal(phone.shown, ONE);
    await at.link.forget();
    await until(() => phone.shown === undefined);
    deepEqual([phone.told[0], phone.told.at(-1)], [`start ${ONE}`, "end"]);
  }),
);
