// When an application's tabs may pass to another browser profile (ARCHITECTURE §4.1): between its
// turns, and with no form of it held.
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
    readonly starting: ReturnType<typeof oneAtATime>;
    readonly moves: (application?: number) => Promise<{ said: string; moved: boolean }>;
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
    const { movesTabs } = tabsGivenUp(runs, starting);
    const moves = async (application?: number) => {
      let moved = false;
      const said = await movesTabs(application, async (givesUp) => {
        givesUp();
        moved = true;
      });
      return { said, moved };
    };
    try {
      await body({ runs, held, starting, moves });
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
