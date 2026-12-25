// When an application's tabs may pass to another browser profile (ARCHITECTURE §4.1): between its
// turns, and with no form of it held or still on its way.
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect, Fiber } from "effect";
import { tabsGivenUp } from "../../src/main/job-profile.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const APPLICATION = 1;
const OTHER = 2;
/** A tab of no other test's. */
const TAB = 9100;

const withRuns = (
  body: (made: {
    readonly runs: ReturnType<typeof sharedRuns>;
    readonly held: Set<string>;
    /** Whether a form the person sent has no answer yet. */
    readonly way: { sends: boolean };
    readonly keeps: (application?: number) => string | null;
    readonly starting: ReturnType<typeof oneAtATime>;
    /** Moves the tabs. `meanwhile` runs as the new profile is written. */
    readonly moves: (
      application?: number,
      meanwhile?: () => void,
    ) => Promise<{ said: string; moved: boolean }>;
  }) => Promise<void>,
) =>
  inWorkspace(async (workspace, folder) => {
    const { options } = await setup(workspace, folder, () => fakeHarness([]));
    const held = new Set<string>();
    const heldForms = (application: number) =>
      application === APPLICATION ? held : new Set<string>();
    const asked = { ...options, heldForms };
    const readers = readerManager(() => assert.fail("No turn opens a page"), asked.changed, asked);
    const runs = sharedRuns(asked, readers);
    const starting = oneAtATime();
    const way = { sends: false };
    const sending = () => way.sends;
    const { keepsTabs, movesTabs } = tabsGivenUp(runs, starting);
    const moves = async (application?: number, meanwhile?: () => void) => {
      let moved = false;
      const move: Parameters<typeof movesTabs>[1]["move"] = async (givesUp) => {
        await Promise.resolve();
        meanwhile?.();
        const kept = givesUp(sending);
        moved = kept === null;
        return kept ?? "given";
      };
      const said = await movesTabs(application, { sending, move });
      return { said, moved };
    };
    try {
      const keeps = (application?: number) => keepsTabs(application, sending);
      await body({ runs, held, way, keeps, starting, moves });
    } finally {
      tabOwners.forget(TAB);
    }
  });

void test("tabs stay while a turn of their application works or a form of it waits", () =>
  withRuns(async ({ runs, held, moves }) => {
    tabOwners.bindPrimary(TAB, APPLICATION);
    const fiber = Effect.runFork(Effect.never);
    runs.working.set(APPLICATION, fiber);
    assert.deepEqual(await moves(APPLICATION), { said: "working", moved: false });
    assert.deepEqual(await moves(OTHER), { said: "given", moved: true });
    assert.deepEqual(await moves(), { said: "given", moved: true });
    runs.working.delete(APPLICATION);
    await Effect.runPromise(Fiber.interrupt(fiber));
    held.add("a form");
    assert.deepEqual(await moves(APPLICATION), { said: "held", moved: false });
    assert.equal(tabOwners.ownerOf(TAB), APPLICATION);
    held.clear();
    assert.deepEqual(await moves(APPLICATION), { said: "given", moved: true });
    assert.equal(tabOwners.ownerOf(TAB), undefined, "its next page opens in tabs of the profile");
  }));

void test("tabs stay while a form the person sent has no answer yet, a new application's too", () =>
  withRuns(async ({ held, way, keeps, moves }) => {
    tabOwners.bindPrimary(TAB, APPLICATION);
    way.sends = true;
    assert.deepEqual(await moves(APPLICATION), { said: "sending", moved: false });
    assert.deepEqual(await moves(), { said: "sending", moved: false });
    assert.equal(tabOwners.ownerOf(TAB), APPLICATION);
    // The person is told so before the question, not after their yes.
    assert.deepEqual([keeps(APPLICATION), keeps()], ["sending", "sending"]);
    held.add("a form");
    assert.equal(keeps(APPLICATION), "held", "the form that waits for their Send it comes first");
    held.clear();
    way.sends = false;
    assert.deepEqual([keeps(APPLICATION), keeps()], [null, null]);
    assert.deepEqual(await moves(APPLICATION), { said: "given", moved: true });
  }));

void test("a form that leaves, or waits, while the new profile is written keeps the tabs", () =>
  withRuns(async ({ held, way, moves }) => {
    tabOwners.bindPrimary(TAB, APPLICATION);
    const sends = () => void (way.sends = true);
    assert.deepEqual(await moves(APPLICATION, sends), { said: "sending", moved: false });
    assert.equal(tabOwners.ownerOf(TAB), APPLICATION, "they are its own still");
    way.sends = false;
    assert.deepEqual(await moves(undefined, sends), { said: "sending", moved: false });
    way.sends = false;
    const waits = () => void held.add("a form");
    assert.deepEqual(await moves(APPLICATION, waits), { said: "held", moved: false });
  }));

void test("a turn that is starting has begun before the tabs may move", () =>
  withRuns(async ({ runs, starting, moves }) => {
    const begun = Promise.withResolvers<void>();
    const fiber = Effect.runFork(Effect.never);
    const turn = starting.inTurn(async () => {
      await begun.promise;
      runs.working.set(APPLICATION, fiber);
    });
    const moving = moves(APPLICATION);
    begun.resolve();
    await turn;
    assert.deepEqual(await moving, { said: "working", moved: false });
    await Effect.runPromise(Fiber.interrupt(fiber));
  }));
