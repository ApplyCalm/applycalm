// Which application a tab answers with while the next one's turn starts or works (ARCHITECTURE
// §4.1), with each application's page in a tab of its own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { startRun } from "@applycalm/core/runs";
import { Effect, Fiber } from "effect";
import { heldTabs, pagesKept } from "../../src/main/held-tabs.ts";
import { readerManager, tabUsers } from "../../src/main/job-readers.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { type KeptPages, keptTabs } from "../../src/main/kept-tabs.ts";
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

async function tabsOf(first: number, { options }: Awaited<ReturnType<typeof setup>>) {
  let made = first;
  const tabs = keptTabs(
    {
      open: (profile) => ({ profile, page: { id: (made += 1), isDestroyed: () => false } }),
      close: () => assert.fail("There is room for every tab"),
      profileOf: () => "1",
      alone: () => true,
      looked: () => false,
      undoing: () => false,
      given: () => undefined,
    },
    (application) => application === FILLED,
    () => [],
    () => undefined,
  );
  const kept: KeptPages = { ...tabs, given: () => undefined, showsAgents: () => true };
  const card = Promise.withResolvers<void>();
  const changed = (id: number) => {
    if (runs.approvals.waitingApprovals(id).length > 0) card.resolve();
  };
  const asked = { ...options, changed, kept };
  const readers = readerManager(() => assert.fail("No turn opens the page"), asked.changed, asked);
  const runs = sharedRuns(asked, readers);
  /** A turn of `application` takes its tab and binds it, as its tools do. */
  const turn = (application: number) => {
    tabs.take(application);
    const { id } = tabs.agents().page;
    tabOwners.bindPrimary(id, application);
    return id;
  };
  const { heldFor } = heldTabs(runs, readers.currentApplication);
  /** Asks the person for `application`, and gives how the card goes again. */
  const asks = async (application: number) => {
    const run = await options.workspace(startRun(application, "codex"));
    const over = new AbortController();
    const asker = runs.approvals.asking({ application, run, ended: over.signal, onSite });
    const command = { kind: "command", command: "pwd", access: [] } as const;
    const answer = asker(command, over.signal, onSite);
    await card.promise;
    return async () => {
      over.abort();
      await answer;
    };
  };
  return { tabs, runs, turn, asks, heldFor, ...tabUsers(readers), ...pagesKept(runs) };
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
      assert.equal(personDrives(), true);
      // The turn of the application whose page it is reads there.
      runs.working.delete(LATER);
      runs.working.set(FILLED, fiber);
      assert.equal(heldFor(filled), undefined);
      assert.equal(browserActivity(), "reading");
      assert.equal(personDrives(), false);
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
      assert.equal(browserActivity(), "reading");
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
