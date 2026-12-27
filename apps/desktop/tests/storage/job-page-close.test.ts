// When the person may close the page of a first tab, and what is left of it (Next 942): not while
// the agent works there or a form waits for their Send it, and only on a yes once a form was started.
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect, Fiber } from "effect";
import { asQueued, formHeld, holdsPage, unsentSince } from "../../src/main/fill-control.ts";
import { pageClosing } from "../../src/main/job-page-close.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const APPLICATION = 1;
const FORM = { application: APPLICATION, address: "https://jobs.example/apply" };
/** Tabs of no other test's. */
const [TAB, POPUP] = [9400, 9401];

const withRuns = (
  body: (made: {
    readonly runs: ReturnType<typeof sharedRuns>;
    /** The forms held on each tab. */
    readonly held: Map<number, string>;
    readonly way: { sends: boolean };
    readonly starting: ReturnType<typeof oneAtATime>;
    readonly keeps: () => string | null;
    /** The person's press, with their yes once `sure`, and whether the page was emptied. */
    readonly press: (sure?: boolean) => Promise<{ said: string; emptied: boolean }>;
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
    const readers = readerManager(() => assert.fail("No turn opens a page"), asked.changed, asked);
    const runs = sharedRuns(asked, readers);
    const starting = oneAtATime();
    const way = { sends: false };
    const { keepsPage, closesPage } = pageClosing(runs, starting);
    const press = async (sure = false) => {
      let emptied = false;
      const close = async () => {
        emptied = true;
      };
      const said = await closesPage({ tab: TAB, sure, sending: () => way.sends, close });
      return { said, emptied };
    };
    tabOwners.bindPrimary(TAB, APPLICATION);
    try {
      await body({ runs, held, way, starting, press, keeps: () => keepsPage(TAB) });
    } finally {
      tabOwners.forget(TAB);
      tabOwners.forget(POPUP);
    }
  });

const unexpected = () => assert.fail("This turn never starts");
const CLOSED = { said: "closed", emptied: true };

void test("a page nobody wrote in closes at once, and its tab stays the application's", () =>
  withRuns(async ({ keeps, press }) => {
    assert.equal(keeps(), null);
    assert.deepEqual(await press(), CLOSED);
    assert.equal(tabOwners.ownerOf(TAB), APPLICATION);
  }));

void test("a page with a form the agent filled or the person used closes only on their yes", () =>
  withRuns(async ({ press }) => {
    for (const starts of [() => tabOwners.markFilled(TAB, FORM), () => tabOwners.personUsed(TAB)]) {
      starts();
      assert.deepEqual(await press(), { said: "asks", emptied: false });
      assert.equal(tabOwners.startedIn(TAB), true, "the question changes nothing");
      assert.deepEqual(await press(true), CLOSED);
      assert.equal(tabOwners.filledFor(TAB), undefined);
      assert.equal(tabOwners.startedIn(TAB), false);
    }
  }));

void test("a page stays while the agent works, a form on it is held or one is on its way, whatever the person said", () =>
  withRuns(async ({ runs, held, way, keeps, press }) => {
    const fiber = Effect.runFork(Effect.never);
    runs.working.set(APPLICATION, fiber);
    assert.equal(keeps(), "working");
    assert.deepEqual(await press(true), { said: "working", emptied: false });
    runs.working.delete(APPLICATION);
    await Effect.runPromise(Fiber.interrupt(fiber));
    held.set(POPUP, "a form in another tab");
    assert.equal(keeps(), null, "that form keeps its own tab alone");
    held.set(TAB, "a form");
    assert.equal(keeps(), "held");
    assert.deepEqual(await press(true), { said: "held", emptied: false });
    held.clear();
    way.sends = true;
    assert.equal(keeps(), null, "nothing tells the button when the site answers");
    assert.deepEqual(await press(true), { said: "sending", emptied: false });
  }));

void test("a turn that is starting has begun before the page may close", () =>
  withRuns(async ({ runs, starting, press }) => {
    const begun = Promise.withResolvers<void>();
    const fiber = Effect.runFork(Effect.never);
    const turn = starting.inTurn(async () => {
      await begun.promise;
      runs.working.set(APPLICATION, fiber);
    });
    const pressed = press(true);
    begun.resolve();
    await turn;
    assert.deepEqual(await pressed, { said: "working", emptied: false });
    await Effect.runPromise(Fiber.interrupt(fiber));
  }));

void test("a closed page keeps no tab from another application, unless one it opened is still there", () =>
  withRuns(async ({ runs, press }) => {
    formHeld(runs, APPLICATION);
    assert.equal(holdsPage(runs, APPLICATION), true);
    tabOwners.inheritChild(TAB, POPUP);
    assert.deepEqual(await press(), CLOSED);
    assert.equal(holdsPage(runs, APPLICATION), true, "the person may have typed in the other tab");
    tabOwners.forget(POPUP);
    assert.deepEqual(await press(), CLOSED);
    assert.equal(holdsPage(runs, APPLICATION), false);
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
    assert.equal(stands(), true);
    await press();
    assert.equal(stands(), false);
  }));
