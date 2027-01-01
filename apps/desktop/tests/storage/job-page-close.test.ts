// When the person may close a page of the browser, and what is left of it (Next 942): not while the
// agent works or a form there is held or on its way, and only on a yes once a form was started.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect, Fiber } from "effect";
import { asQueued, formHeld, holdsPage, unsentSince } from "../../src/main/fill-control.ts";
import {
  CLEAR_LIMIT_MS,
  CLOSE_LIMIT_MS,
  type OpenPage,
  pageClosing,
} from "../../src/main/job-page-close.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import type { PageClosed } from "../../src/shared/page-close.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const APPLICATION = 1;
const FORM = { application: APPLICATION, address: "https://jobs.example/apply" };
/** Tabs of no other test's. */
const [TAB, POPUP, OWN] = [9400, 9401, 9402];

/** The first tab, one its page opened, and one the person opened. */
function opens() {
  tabOwners.bindPrimary(TAB, APPLICATION);
  for (const id of [POPUP, OWN]) tabOwners.inheritChild(TAB, id);
  tabOwners.markOwn(OWN);
}

const withRuns = (
  body: (made: {
    readonly runs: ReturnType<typeof sharedRuns>;
    /** The forms held on each tab. */
    readonly held: Map<number, string>;
    /** The page the tab shows. */
    readonly page: {
      sends: boolean;
      started: boolean;
      visit: number;
      /** How often the person's use of the application's page was told. */
      used: number;
      /** Whether it never answers as it is closed. */
      hangs: boolean;
    };
    readonly starting: ReturnType<typeof oneAtATime>;
    readonly closing: ReturnType<typeof pageClosing>;
    /** The person's press on the X of `tab`, or their yes to the page `yesTo`, and what closed. */
    readonly press: (
      yesTo?: number | null,
      tab?: number,
    ) => Promise<{ said: PageClosed; closed: boolean }>;
  }) => Promise<void>,
) =>
  inWorkspace(async (workspace, folder) => {
    const { options } = await setup(workspace, folder, () => fakeHarness([]));
    const held = new Map<number, string>();
    const heldForms = (application: number, tab?: number) =>
      new Set(
        [...held].flatMap(([on, form]) =>
          application === APPLICATION && (tab === undefined || on === tab) ? [form] : [],
        ),
      );
    const asked = { ...options, heldForms };
    const readers = readerManager(asked.changed, asked);
    const runs = sharedRuns(asked, readers);
    const starting = oneAtATime();
    const page = { sends: false, started: false, visit: 1, used: 0, hangs: false };
    const closing = pageClosing(runs, starting, () => undefined);
    const press = async (yesTo: number | null = null, tab = TAB) => {
      let closed = false;
      const said = await closing.closesPage(
        { tab, yesTo },
        {
          visit: () => page.visit,
          started: () => page.started,
          sending: () => page.sends,
          used: () => (page.used += 1),
          close: async () => {
            if (page.hangs) await Promise.withResolvers<void>().promise;
            closed = true;
            return tab === TAB;
          },
        },
      );
      return { said, closed };
    };
    opens();
    try {
      await body({ runs, held, page, starting, closing, press });
    } finally {
      for (const id of [TAB, POPUP, OWN]) tabOwners.forget(id);
    }
  });

const unexpected = () => assert.fail("This turn never starts");
const CLOSED = { said: "closed", closed: true };

void test("a page nobody began a form in closes at once, and a first tab stays its application's", () =>
  withRuns(async ({ press }) => {
    tabOwners.markFilled(TAB, FORM);
    assert.deepEqual(await press(null, POPUP), CLOSED);
    assert.equal(tabOwners.filledFor(TAB), APPLICATION, "the first tab has its form still");
    assert.deepEqual(await press(), CLOSED);
    assert.equal(tabOwners.filledFor(TAB), undefined);
    assert.equal(tabOwners.ownerOf(TAB), APPLICATION);
  }));

void test("a started form closes in any tab only on a yes about that very page", () =>
  withRuns(async ({ page, press }) => {
    page.started = true;
    for (const tab of [TAB, POPUP]) {
      const asked = { said: { asks: page.visit }, closed: false };
      assert.deepEqual(await press(null, tab), asked);
      page.visit += 1;
      assert.deepEqual(await press(page.visit - 1, tab), { said: "moved", closed: false });
      assert.deepEqual(await press(page.visit, tab), CLOSED);
    }
  }));

void test("any tab's page stays while the agent works, its form is held or is on its way, whatever the person said", () =>
  withRuns(async ({ runs, held, page, closing, press }) => {
    const keeps = (tab: number) => closing.keepsPage(tab, { sending: () => page.sends });
    const stays = async (why: PageClosed, ...tabs: number[]) => {
      for (const tab of tabs) {
        assert.equal(keeps(tab), why);
        assert.deepEqual(await press(page.visit, tab), { said: why, closed: false });
      }
    };
    const fiber = Effect.runFork(Effect.never);
    runs.working.set(APPLICATION, fiber);
    await stays("working", TAB, POPUP);
    // The person opened this one, where the agent never works.
    assert.equal(keeps(OWN), null);
    page.started = true;
    assert.deepEqual(await press(null, OWN), { said: { asks: page.visit }, closed: false });
    page.started = false;
    assert.deepEqual(await press(null, OWN), CLOSED);
    runs.working.delete(APPLICATION);
    await Effect.runPromise(Fiber.interrupt(fiber));
    held.set(POPUP, "a form").set(OWN, "another");
    await stays("held", POPUP, OWN);
    assert.equal(keeps(TAB), null, "that form keeps its own tab alone");
    held.clear();
    page.sends = true;
    await stays("sending", TAB, POPUP, OWN);
    page.sends = false;
    assert.equal(keeps(TAB), null);
  }));

void test("a turn that is starting has begun before the page may close", () =>
  withRuns(async ({ runs, starting, press }) => {
    const begun = Promise.withResolvers<void>();
    const fiber = Effect.runFork(Effect.never);
    const turn = starting.inTurn(async () => {
      await begun.promise;
      runs.working.set(APPLICATION, fiber);
    });
    const pressed = press(1);
    begun.resolve();
    await turn;
    assert.deepEqual(await pressed, { said: "working", closed: false });
    await Effect.runPromise(Fiber.interrupt(fiber));
  }));

void test("another application may have the tab once no page of this one is left there", () =>
  withRuns(async ({ runs, closing, press }) => {
    formHeld(runs, APPLICATION);
    await press();
    assert.equal(holdsPage(runs, APPLICATION), true, "the tab beside it may hold a form");
    closing.pageLetGo(APPLICATION);
    assert.equal(holdsPage(runs, APPLICATION), false);
  }));

void test("the line is asked for the next one only once the tab holds no page the person used", () =>
  withRuns(async ({ runs, starting }) => {
    tabOwners.markAsked(TAB, FORM);
    tabOwners.personUsed(TAB);
    const held: boolean[] = [];
    const { closesPage } = pageClosing(runs, starting, () =>
      held.push(tabOwners.keepsAsked(TAB, APPLICATION)),
    );
    const page = {
      visit: () => 1,
      started: () => true,
      sending: () => false,
      used: () => undefined,
      close: () => Promise.resolve(true),
    };
    assert.deepEqual(await closesPage({ tab: TAB, yesTo: null }, page), { asks: 1 });
    assert.deepEqual(held, [], "the question comes first");
    assert.equal(await closesPage({ tab: TAB, yesTo: 1 }, page), "closed");
    assert.deepEqual(held, [false]);
  }));

void test("a fill asked for before the page closed takes no tab after it", () =>
  withRuns(async ({ runs, press }) => {
    const unsent = unsentSince(runs, APPLICATION);
    const queued = asQueued(runs, {
      application: APPLICATION,
      link: FORM.address,
      turn: unexpected,
      unsent,
      fillSite: unexpected,
    });
    const stands = () => "unsent" in queued && queued.unsent?.();
    await press(null, POPUP);
    assert.equal(stands(), true, "a fill takes the first tab alone");
    await press();
    assert.equal(stands(), false);
  }));

void test("only the first tab's close takes an application's page back from the waiting line", () =>
  withRuns(async ({ page, press }) => {
    await press(null, POPUP);
    assert.equal(page.used, 0, "its Hand back still waits for its turn");
    await press();
    assert.equal(page.used, 1);
  }));

void test("a page that never closes fails its press and holds up no turn", (t) =>
  withRuns(async ({ page, starting, press }) => {
    tabOwners.markFilled(TAB, FORM);
    page.hangs = true;
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const pressed = assert.rejects(press(), /did not close in time/);
    let began = false;
    const turn = starting.inTurn(async () => {
      began = true;
    });
    await setImmediate();
    assert.equal(began, false);
    t.mock.timers.tick(CLOSE_LIMIT_MS);
    await pressed;
    await turn;
    assert.equal(began, true);
    assert.equal(tabOwners.filledFor(TAB), APPLICATION, "its form is there still");
  }));

/** The pages of a browser profile: the first tab, one its page opened, and one of nobody's. */
function profileTabs(closing: ReturnType<typeof pageClosing>) {
  const did: string[] = [];
  const sends = new Set<number>();
  const fails = new Set<number>();
  /** What happens as the page of a tab closes, once. */
  const meanwhile = new Map<number, () => void>();
  const pageOf = (tab: number): OpenPage => ({
    visit: () => 1,
    started: () => true,
    sending: () => sends.has(tab),
    used: () => undefined,
    close: async () => {
      if (fails.has(tab)) throw new Error("The page did not go");
      did.push(`close ${tab}`);
      const empties = all.find((one) => one.tab === tab);
      if (empties) empties.empty = true;
      meanwhile.get(tab)?.();
      meanwhile.delete(tab);
      return tab === TAB;
    },
  });
  const all: { tab: number; application: number | undefined; empty: boolean }[] = [
    { tab: POPUP, application: APPLICATION, empty: false },
    { tab: TAB, application: APPLICATION, empty: false },
    { tab: NOBODYS, application: undefined, empty: false },
    { tab: NOBODYS + 1, application: undefined, empty: true },
  ];
  const tabs = {
    pages: () => all.map((one) => ({ ...one, page: pageOf(one.tab) })),
    uses: (application: number) => application !== ELSEWHERE,
  };
  /** The page of `tab` shows a site again, as one that goes on to another address does. */
  const reopens = (tab: number) => {
    const page = all.find((one) => one.tab === tab);
    if (page) page.empty = false;
  };
  const erases = {
    hangs: false,
    meanwhile: () => undefined as void,
    over: undefined as AbortSignal | undefined,
  };
  const clear = () =>
    closing.clearsPages(tabs, async (over?: AbortSignal) => {
      erases.over = over;
      if (erases.hangs) await new Promise(() => undefined);
      did.push("clear");
      const { meanwhile: once } = erases;
      erases.meanwhile = () => undefined;
      once();
    });
  return { did, sends, fails, tabs, clear, meanwhile, reopens, erases };
}
const NOBODYS = 9410;
/** An application whose pages open in another profile. */
const ELSEWHERE = 3;

void test("a profile's data goes once every page there closed, a started form's too", () =>
  withRuns(async ({ runs, closing }) => {
    tabOwners.markFilled(TAB, FORM);
    const elsewhere = Effect.runFork(Effect.never);
    runs.working.set(ELSEWHERE, elsewhere);
    const { did, clear } = profileTabs(closing);
    assert.deepEqual(await clear(), []);
    assert.deepEqual(did, [`close ${POPUP}`, `close ${TAB}`, `close ${NOBODYS}`, "clear"]);
    assert.equal(tabOwners.filledFor(TAB), undefined);
    assert.equal(tabOwners.ownerOf(TAB), APPLICATION, "Hand back still opens its form there");
    await Effect.runPromise(Fiber.interrupt(elsewhere));
  }));

void test("a page sent from a phone while another one closes stays, with the profile's data", () =>
  withRuns(async ({ closing }) => {
    const { did, sends, clear, meanwhile } = profileTabs(closing);
    meanwhile.set(POPUP, () => void sends.add(NOBODYS));
    assert.deepEqual(await clear(), [{ application: undefined, why: "sending" }]);
    assert.deepEqual(did, [`close ${POPUP}`]);
  }));

void test("a page that opens again before or while the data goes is closed too, and its data goes", () =>
  withRuns(async ({ closing }) => {
    const { did, clear, meanwhile, reopens, erases } = profileTabs(closing);
    meanwhile.set(TAB, () => reopens(TAB));
    erases.meanwhile = () => reopens(NOBODYS);
    assert.deepEqual(await clear(), []);
    const first = [`close ${POPUP}`, `close ${TAB}`, `close ${TAB}`, `close ${NOBODYS}`, "clear"];
    assert.deepEqual(did, [...first, `close ${NOBODYS}`, "clear"]);
  }));

void test("what a page sends as it closes keeps no data, as no page is there any more", () =>
  withRuns(async ({ closing }) => {
    const { did, sends, clear, meanwhile } = profileTabs(closing);
    meanwhile.set(TAB, () => void sends.add(TAB));
    assert.deepEqual(await clear(), []);
    assert.equal(did.at(-1), "clear");
  }));

void test("a page that has to stay once the data went leaves the profile cleared", () =>
  withRuns(async ({ closing }) => {
    const { did, sends, tabs, clear, reopens, erases } = profileTabs(closing);
    erases.meanwhile = () => {
      reopens(NOBODYS);
      sends.add(NOBODYS);
    };
    assert.deepEqual(await clear(), []);
    assert.deepEqual(did, [`close ${POPUP}`, `close ${TAB}`, `close ${NOBODYS}`, "clear"]);
    const open = tabs.pages().filter(({ empty }) => !empty);
    assert.deepEqual(
      open.map(({ tab }) => tab),
      [NOBODYS],
      "the page stays with what it sends",
    );
  }));

void test("a page that opens again and again fails the clear and leaves the data", () =>
  withRuns(async ({ closing }) => {
    const { did, clear, meanwhile, reopens } = profileTabs(closing);
    const again = () => {
      reopens(TAB);
      queueMicrotask(() => meanwhile.set(TAB, again));
    };
    meanwhile.set(TAB, again);
    await assert.rejects(clear(), /kept opening/);
    assert.equal(did.includes("clear"), false);
  }));

void test("data that never goes fails the clear and holds up no turn", (t) =>
  withRuns(async ({ closing, starting }) => {
    const { clear, erases } = profileTabs(closing);
    erases.hangs = true;
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const failed = assert.rejects(clear(), /did not end in time/);
    let began = false;
    const turn = starting.inTurn(async () => {
      began = true;
    });
    await setImmediate();
    assert.equal(began, false);
    assert.equal(erases.over?.aborted, false);
    t.mock.timers.tick(CLEAR_LIMIT_MS);
    await failed;
    assert.equal(erases.over?.aborted, true, "a delete that comes late takes no newer sign-in");
    await turn;
    assert.equal(began, true);
  }));

void test("a profile keeps its data and pages while one of them is in use, and says whose", () =>
  withRuns(async ({ runs, held, closing }) => {
    const { did, sends, tabs, clear } = profileTabs(closing);
    const stays = async (...kept: { application: number | undefined; why: string }[]) => {
      assert.deepEqual(closing.keptIn(tabs), kept);
      assert.deepEqual(await clear(), kept);
    };
    held.set(POPUP, "a form");
    await stays({ application: APPLICATION, why: "held" });
    sends.add(NOBODYS);
    await stays(
      { application: APPLICATION, why: "held" },
      { application: undefined, why: "sending" },
    );
    held.clear();
    sends.clear();
    // This one has no page there yet, and its turn may open one at any moment.
    const fiber = Effect.runFork(Effect.never);
    runs.working.set(2, fiber);
    await stays({ application: 2, why: "working" });
    assert.deepEqual(did, []);
    runs.working.delete(2);
    await Effect.runPromise(Fiber.interrupt(fiber));
    assert.deepEqual(await clear(), []);
  }));

void test("a page that does not close keeps the profile's data", () =>
  withRuns(async ({ closing }) => {
    const { did, fails, clear } = profileTabs(closing);
    fails.add(TAB);
    await assert.rejects(clear(), /did not go/);
    assert.deepEqual(did, [`close ${POPUP}`]);
  }));
