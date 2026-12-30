// Which application a tab answers with while the next one's turn starts or works (ARCHITECTURE
// §4.1), with each application's page in a tab of its own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { handedTo } from "@applycalm/browser-engine/page-owners";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { startRun } from "@applycalm/core/runs";
import { Effect, Fiber } from "effect";
import { heldTabs, pagesKept } from "../../src/main/held-tabs.ts";
import {
  type ReaderManager,
  readerManager,
  startsIn,
  tabUsers,
} from "../../src/main/job-readers.ts";
import { type Driven, type Runs, sharedRuns } from "../../src/main/job-tools.ts";
import { takeControl } from "../../src/main/take-control.ts";
import { type KeptPages, keptTabs } from "../../src/main/kept-tabs.ts";
import { pageCrashed } from "../../src/main/page-crash.ts";
import { agentTakes } from "../../src/main/tab-driver.ts";
import { owned } from "./made-owner.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const FILLED = 1;
const LATER = 2;

const onSite = () => Promise.resolve(true);

/** The runs of an app whose tabs count up from `first`, where the page of `FILLED` waits. */
const inTabs = (first: number, body: (made: Awaited<ReturnType<typeof tabsOf>>) => Promise<void>) =>
  inWorkspace(async (workspace, folder) => {
    const made = await tabsOf(first, await setup(workspace, folder, () => fakeHarness([])));
    try {
      await body(made);
    } finally {
      for (const { page } of made.tabs.all()) tabOwners.forget(page.id);
    }
  });

/** The readers, whose pages are stand-ins by their tab, as nothing here opens one. */
const readersOf = (asked: Parameters<typeof sharedRuns>[0]): ReaderManager => ({
  ...readerManager(asked.changed, asked),
  readingOn: (tab) => {
    const application = tabOwners.ownerOf(tab);
    if (application === undefined) return undefined;
    const url = "https://orchard-lane.example/apply";
    const navigationHistory = { getAllEntries: () => [{ url }], getActiveIndex: () => 0 };
    const page = { id: tab, isDestroyed: () => false, getURL: () => url, navigationHistory };
    handedTo(page, application);
    return { application, page };
  },
});

/** Plays turns of applications in `tabs`, each on show as it takes them. */
function turnsOf(
  tabs: { readonly take: (application: number) => { readonly page: { readonly id: number } } },
  runs: Runs,
  on: { show: number | undefined },
) {
  /** A turn of `application` takes its tab and binds it, as its tools do. */
  const turn = (application: number) => {
    const { id } = tabs.take(application).page;
    tabOwners.bindPrimary(id, application);
    on.show = id;
    return id;
  };
  /** A fill of `application` at work, whose agent has its tab. */
  const fills = (application: number) => {
    const tab = turn(application);
    const fiber = Effect.runFork(Effect.never);
    const driven: Driven = { turnId: application * 10, owner: owned(), run: application };
    runs.latestRun.set(application, { run: application, over: new AbortController().signal });
    runs.working.set(application, fiber);
    runs.driven.set(application, driven);
    agentTakes(runs, application);
    return { tab, fiber, driven, ends: () => Effect.runPromise(Fiber.interrupt(fiber)) };
  };
  return { turn, fills };
}

/** Asks the person for an application, up to its `card`, and gives how the card goes again. */
const asksOf = (runs: Runs, card: Promise<void>) => async (application: number) => {
  const run = await runs.options.workspace(startRun(application, "codex"));
  const over = new AbortController();
  const asker = runs.approvals.asking({ application, run, ended: over.signal, onSite });
  const command = { kind: "command", command: "pwd", access: [] } as const;
  const answer = asker(command, over.signal, onSite);
  await card;
  return async () => {
    over.abort();
    await answer;
  };
};

/** What the page is told of the fill of `application` that drives its tab. */
const drives = (application: number) => ({
  application: String(application),
  turnId: application * 10,
});

async function tabsOf(first: number, { options }: Awaited<ReturnType<typeof setup>>) {
  let made = first;
  /** The pages opened from each first one, and the tab the pane shows. */
  const popups = new Map<number, number[]>();
  const on: { show: number | undefined } = { show: undefined };
  const tabs = keptTabs(
    {
      most: 5,
      open: (profile) => ({ profile, page: { id: (made += 1), isDestroyed: () => false } }),
      close: () => assert.fail("There is room for every tab"),
      profileOf: () => "1",
      alone: () => true,
      looked: () => false,
      undoing: () => false,
      held: () => false,
      given: () => undefined,
    },
    {
      holds: (id) => id === FILLED,
      works: (id) => pagesKept(runs).worksOn(id),
      holdsForm: () => false,
    },
    ({ id }) => (popups.get(id) ?? []).map((popup) => ({ id: popup, isDestroyed: () => false })),
    () => undefined,
  );
  const kept: KeptPages = { ...tabs, given: () => undefined, shown: () => on.show };
  /** The tab whose forms were asked for as a start dropped some, each with its application. */
  const dropped: [application: number, tab: number | undefined][] = [];
  const heldForms = (application: number, tab?: number) => {
    if (tab !== undefined) dropped.push([application, tab]);
    return new Set<string>();
  };
  const card = Promise.withResolvers<void>();
  const changed = (id: number) => {
    if (runs.approvals.waitingApprovals(id).length > 0) card.resolve();
  };
  const asked = { ...options, changed, kept, heldForms };
  const readers = readersOf(asked);
  const runs = sharedRuns(asked, readers);
  const plays = turnsOf(tabs, runs, on);
  const { heldFor } = heldTabs(runs, readers.currentApplication);
  const asks = asksOf(runs, card.promise);
  const played = { tabs, runs, readers, on, popups, dropped, ...plays, asks, heldFor };
  return { ...played, ...tabUsers(readers), ...pagesKept(runs) };
}

void test("a tab a turn takes is its application's before the turn's tools open the page", () =>
  inTabs(9500, async ({ tabs, turn, heldFor, tabUser, sendsOn }) => {
    const [filled, later] = [turn(FILLED), turn(LATER)];
    assert.notEqual(filled, later);
    // The person hands the first form back, and sends it before the turn has the page.
    tabs.take(FILLED);
    const told = (tab: number) => [tabUser(tab), sendsOn(tab), heldFor(tab)];
    assert.deepEqual(told(filled), [FILLED, FILLED, FILLED]);
    assert.deepEqual(told(later), [LATER, LATER, LATER]);
  }));

void test("a turn that opens no page leaves the form in the agent's last tab to the person", () =>
  inTabs(9600, async ({ runs, turn, heldFor, browserActivity, personDrives }) => {
    const filled = turn(FILLED);
    const fiber = Effect.runFork(Effect.never);
    runs.working.set(LATER, fiber);
    try {
      assert.equal(heldFor(filled), FILLED);
      assert.equal(browserActivity(), "person");
      assert.equal(personDrives(filled), true);
      // The turn of the application whose page it is reads there.
      runs.working.delete(LATER);
      runs.working.set(FILLED, fiber);
      assert.equal(heldFor(filled), undefined);
      assert.equal(browserActivity(), "reading");
      assert.equal(personDrives(filled), false);
    } finally {
      await Effect.runPromise(Fiber.interrupt(fiber));
    }
  }));

void test("a page that waits is the person's on their phone, whoever works beside it", () =>
  inTabs(9700, async ({ runs, turn, tabActivity, browserActivity }) => {
    const [filled, later] = [turn(FILLED), turn(LATER)];
    const fiber = Effect.runFork(Effect.never);
    runs.working.set(LATER, fiber);
    try {
      // The pane shows the page the next one's turn reads.
      assert.equal(browserActivity(), "reading");
      assert.deepEqual([tabActivity(filled), tabActivity(later)], ["person", "reading"]);
    } finally {
      await Effect.runPromise(Fiber.interrupt(fiber));
    }
  }));

void test("a card shows as waiting beside its own application's page alone", () =>
  inTabs(9700, async ({ runs, turn, asks, browserActivity }) => {
    const fiber = Effect.runFork(Effect.never);
    runs.working.set(FILLED, fiber);
    const goes = await asks(FILLED);
    try {
      turn(LATER);
      assert.equal(browserActivity(), "person");
      turn(FILLED);
      assert.equal(browserActivity(), "waiting");
    } finally {
      await goes();
      await Effect.runPromise(Fiber.interrupt(fiber));
    }
    assert.equal(runs.approvals.waitingApprovals(FILLED).length, 0);
  }));

void test("two applications at work each have their own tab, line and driver", () =>
  inTabs(9800, async ({ fills, popups, on, heldFor, sendsOn, ...asked }) => {
    const [one, other] = [fills(FILLED), fills(LATER)];
    const popup = 9890;
    popups.set(one.tab, [popup]);
    tabOwners.inheritChild(one.tab, popup);
    try {
      assert.notEqual(one.tab, other.tab);
      const tabs = [one.tab, popup, other.tab];
      assert.deepEqual(
        tabs.map((tab) => heldFor(tab)),
        [FILLED, FILLED, LATER],
      );
      assert.deepEqual(
        tabs.map((tab) => sendsOn(tab)),
        [FILLED, FILLED, LATER],
      );
      assert.deepEqual(tabs.map(asked.tabActivity), [
        drives(FILLED),
        drives(FILLED),
        drives(LATER),
      ]);
      // The pane tells of the application it shows, whichever took its tab last.
      on.show = one.tab;
      assert.deepEqual(asked.browserActivity(), drives(FILLED));
      on.show = undefined;
      assert.equal(asked.browserActivity(), "person");
      // One of them is with the person, and the other goes on.
      one.driven.owner.toPerson();
      assert.deepEqual([one.tab, other.tab].map(asked.personDrives), [true, false]);
      assert.deepEqual([one.tab, other.tab].map(asked.tabActivity), ["person", drives(LATER)]);
    } finally {
      tabOwners.forget(popup);
      await Promise.all([one.ends(), other.ends()]);
    }
  }));

void test("a start drops the forms of its own tabs alone, whichever tabs were taken last", () =>
  inTabs(9900, async ({ readers, fills, turn, dropped, popups }) => {
    const later = fills(LATER);
    const filled = turn(FILLED);
    popups.set(later.tab, [9990]);
    try {
      // Both were archived and came back to work, so the readers know them.
      for (const application of [LATER, FILLED]) {
        tabOwners.leaveOwner(application);
        readers.returns(application);
      }
      dropped.length = 0;
      readers.startEnded(LATER, true);
      const own = [later.tab, 9990];
      assert.deepEqual(dropped, [
        ...own.map((tab) => [LATER, tab]),
        ...own.map((tab) => [FILLED, tab]),
      ]);
      assert.ok(!own.includes(filled));
    } finally {
      await later.ends();
    }
  }));

void test("only those with a page in the tabs a turn takes hear that its start began or ended", () => {
  const [turns, popup, others, elsewhere] = [9950, 9951, 9952, 9953];
  const kept = {
    turnsTabs: (application: number) => (application === LATER ? [turns, popup] : []),
    turnIn: () => undefined,
  };
  const heard: number[] = [];
  const hears = (application: number) => void heard.push(application);
  try {
    // A window that the application before opened is still in the tabs the turn takes.
    tabOwners.bindPrimary(turns, FILLED);
    tabOwners.inheritChild(turns, popup);
    tabOwners.bindPrimary(others, 3);
    tabOwners.inheritChild(others, elsewhere);
    const starts = startsIn(kept);
    starts.begins(LATER)(hears);
    starts.begins(LATER)(hears);
    assert.deepEqual(heard, [FILLED], "once for each start, and nothing of the third's changed");
    assert.deepEqual(starts.ends(LATER), [FILLED]);
    assert.deepEqual(starts.ends(LATER), [], "its start is over");
    // With one tab for all, each of them waits.
    startsIn(undefined).begins(LATER)(hears);
    assert.deepEqual(
      heard.slice(1).toSorted((one, other) => one - other),
      [FILLED, 3],
    );
  } finally {
    for (const tab of [turns, popup, others, elsewhere]) tabOwners.forget(tab);
  }
});

void test("a move from the browser bar or a crash ends the turn of that tab alone", () =>
  inTabs(10_000, async ({ runs, fills }) => {
    const [one, other] = [fills(FILLED), fills(LATER)];
    const ended = () => [one, other].map(({ fiber }) => runs.stoppedBy.get(fiber));
    try {
      await takeControl(runs, { tab: one.tab });
      assert.deepEqual(ended(), ["tookControl", undefined]);
      assert.deepEqual(
        [one, other].map(({ driven }) => driven.owner.isPersons()),
        [true, false],
      );
      pageCrashed(runs, one.tab);
      assert.deepEqual(ended(), ["tookControl", undefined], "no agent has that tab any more");
      pageCrashed(runs, other.tab);
      assert.deepEqual(ended(), ["tookControl", "tabCrashed"]);
    } finally {
      await Promise.all([one.ends(), other.ends()]);
    }
  }));

void test("a turn's application counts as at work from its run on, until its agent is gone", () =>
  inTabs(10_100, async ({ runs, worksOn }) => {
    const over = new AbortController();
    assert.equal(worksOn(LATER), false);
    runs.latestRun.set(LATER, { run: 1, over: over.signal });
    assert.equal(worksOn(LATER), true, "its tools go up, and no fiber runs yet");
    const fiber = Effect.runFork(Effect.never);
    runs.working.set(LATER, fiber);
    assert.equal(worksOn(LATER), true);
    await Effect.runPromise(Fiber.interrupt(fiber));
    assert.equal(worksOn(LATER), false, "nothing acts there while its end is saved");
    runs.working.delete(LATER);
    over.abort();
    assert.equal(worksOn(LATER), false);
  }));
